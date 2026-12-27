package to.kryo.mobile

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import java.security.MessageDigest

/** APK updates come from our public release (or, when GitHub does not answer,
 * from the Kryoto Nodes: [prepareInstallFile]), and must carry the same
 * Android signing certificate as the installed app. Android confirms install. */
object MobileUpdater {
    private const val RELEASE = "https://api.github.com/repos/Kryoto-Dev/kryoto-mobile/releases/latest"
    /** Kryoto Mobile Preview (`to.kryo.mobile.preview`) updates from the rolling `preview` pre-release instead. */
    private const val PREVIEW_RELEASE = "https://api.github.com/repos/Kryoto-Dev/kryoto-mobile/releases/tags/preview"

    private fun isPreview(c: Context) = c.packageName.endsWith(".preview")

    private fun open(url: String, depth: Int = 0): HttpURLConnection {
        val uri = URI(url)
        require(depth <= 5 && uri.scheme == "https" && uri.userInfo == null && uri.port in listOf(-1, 443) &&
            uri.host in setOf("api.github.com", "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com")) { "Untrusted update address." }
        if (uri.host == "github.com") require(uri.path.startsWith("/Kryoto-Dev/kryoto-mobile/releases/download/"))
        val conn = uri.toURL().openConnection() as HttpURLConnection
        conn.connectTimeout = 10_000
        conn.readTimeout = 30_000
        conn.instanceFollowRedirects = false
        conn.setRequestProperty("User-Agent", "Kryoto-Mobile")
        if (conn.responseCode in listOf(301, 302, 303, 307, 308)) {
            val next = uri.resolve(conn.getHeaderField("Location")).toString()
            conn.disconnect()
            return open(next, depth + 1)
        }
        if (conn.responseCode !in 200..299) { conn.disconnect(); error("The update server did not answer. Try again later.") }
        return conn
    }

    /**
     * `1.2.3` or a Preview build's `1.2.3-preview.N`: the three numbers, then the
     * Preview build number (a release counts above every preview of it).
     */
    fun newer(candidate: String, installed: String): Boolean {
        fun parts(v: String): List<Int>? {
            val bare = v.removePrefix("v")
            val core = bare.substringBefore('-')
            val nums = core.split('.').takeIf { it.size == 3 }?.map { it.toIntOrNull() ?: return null } ?: return null
            val pre = if (bare.contains('-')) bare.substringAfter("-preview.", "").toIntOrNull() ?: return null else Int.MAX_VALUE
            return nums + pre
        }
        val a = parts(candidate) ?: return false
        val b = parts(installed) ?: return false
        for (i in 0..3) if (a[i] != b[i]) return a[i] > b[i]
        return false
    }

    fun check(c: Context): JSONObject {
        val preview = isPreview(c)
        val conn = open(if (preview) PREVIEW_RELEASE else RELEASE)
        val release = try { conn.inputStream.bufferedReader().use { JSONObject(it.readText()) } } finally { conn.disconnect() }
        // The rolling `preview` tag says nothing of the build: its name does ("Kryoto Mobile Preview 0.3.6-preview.12").
        val version = if (preview) release.optString("name").substringAfterLast(' ') else release.optString("tag_name").removePrefix("v")
        @Suppress("DEPRECATION")
        val installed = c.packageManager.getPackageInfo(c.packageName, 0).versionName ?: "0.0.0"
        val out = JSONObject().put("version", version).put("available", false)
        if ((release.optBoolean("prerelease") && !preview) || release.optBoolean("draft") || !newer(version, installed)) return out
        val prefix = if (preview) "Kryoto-Mobile-Preview" else "Kryoto-Mobile"
        val assets = release.optJSONArray("assets") ?: return out
        for (abi in Build.SUPPORTED_ABIS) {
            for (i in 0 until assets.length()) {
                val asset = assets.getJSONObject(i)
                if (asset.optString("name") == "${prefix}_${version}_${abi}.apk") {
                    return out.put("available", true).put("url", asset.getString("browser_download_url"))
                        .put("digest", asset.optString("digest")).put("size", asset.optLong("size"))
                }
            }
        }
        return out
    }

    fun prepareInstall(c: Context): Intent {
        val update = check(c)
        require(update.optBoolean("available")) { "You already have the newest compatible version." }
        val apk = File(c.cacheDir, "kryoto-update.apk")
        val partial = File(c.cacheDir, "kryoto-update.part")
        try {
            val conn = open(update.getString("url"))
            val digest = MessageDigest.getInstance("SHA-256")
            var size = 0L
            try {
                conn.inputStream.use { input -> partial.outputStream().use { output ->
                    val buffer = ByteArray(65536)
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        size += n
                        require(size <= 256L * 1024 * 1024) { "Update file is too large." }
                        digest.update(buffer, 0, n)
                        output.write(buffer, 0, n)
                    }
                } }
            } finally { conn.disconnect() }
            require(size == update.getLong("size")) { "Update download was incomplete. Try again." }
            val expected = update.optString("digest")
            if (expected.startsWith("sha256:")) require(digest.digest().joinToString("") { "%02x".format(it) } == expected.removePrefix("sha256:")) { "Update verification failed." }
            verify(c, partial)
            if (apk.exists()) require(apk.delete())
            require(partial.renameTo(apk))
            return installIntent(c, apk)
        } finally { partial.delete() }
    }

    /**
     * An APK the app fetched from the Kryoto Nodes (update_nodes.rs, which
     * already checked its SHA-256 and size): only a file directly in the cache
     * folder, then the same checks as a GitHub update. One that fails is deleted.
     * Kryoto Mobile Preview never takes one: the catalog has no Preview channel.
     */
    fun prepareInstallFile(c: Context, path: String): Intent {
        require(!isPreview(c)) { "Kryoto Preview updates from its own release only." }
        val cache = c.cacheDir.canonicalFile
        val file = File(path).canonicalFile
        require(file.parentFile == cache && file.name.endsWith(".apk") && file.isFile) { "Untrusted update file." }
        try {
            verify(c, file)
        } catch (e: Exception) {
            file.delete()
            throw e
        }
        return installIntent(c, file)
    }

    /**
     * The one check every update file passes before Android is asked to
     * install it: a Kryoto Mobile APK (this package), newer than the installed
     * version, signed with the installed app's signing key.
     */
    private fun verify(c: Context, file: File) {
        @Suppress("DEPRECATION")
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        @Suppress("DEPRECATION")
        val candidate = c.packageManager.getPackageArchiveInfo(file.absolutePath, flags) ?: error("Invalid update file.")
        @Suppress("DEPRECATION")
        val current = c.packageManager.getPackageInfo(c.packageName, flags)
        require(candidate.packageName == c.packageName && newer(candidate.versionName ?: "", current.versionName ?: "")) { "This is not a newer Kryoto Mobile update." }
        @Suppress("DEPRECATION")
        fun signatures(info: android.content.pm.PackageInfo): Set<String> {
            val certs = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
            return certs?.map { it.toCharsString() }?.toSet() ?: emptySet()
        }
        val signers = signatures(current)
        require(signers.isNotEmpty() && signatures(candidate) == signers) { "This app uses a different signing key. Install the stable release from kryo.to/mobile first; future updates will install here." }
    }

    /** Android's install screen for a checked APK in the cache folder (FileProvider's `cache-path`). */
    private fun installIntent(c: Context, apk: File): Intent {
        val uri = FileProvider.getUriForFile(c, "${c.packageName}.fileprovider", apk)
        return Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
}
