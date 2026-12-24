// A copy of kryo.to lib/notifications.ts (rc/next-update, December 2026): the notification types, channels and
// groups the settings grid draws. The site file has no imports, so it is taken whole; copy it again when
// the site adds a type. The server re-applies its own rules on every save, so a stale copy only mis-draws the grid.

/**
 * Notification types, channels and defaults. Shared by the server and the
 * browser, so it carries no server imports.
 *
 * The shape of the system: a notification has a TYPE (what happened) and is
 * delivered over one or more CHANNELS (how you hear about it). Every
 * type/channel pair is a switch the account owner controls, except the handful
 * marked `forced`, which exist so nobody can accidentally turn off the mail
 * telling them their password was changed.
 */

export const NOTIFICATION_CHANNELS = ['inapp', 'email', 'push', 'discord'] as const
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number]

export const CHANNEL_LABEL: Record<NotificationChannel, string> = {
  inapp: 'On site',
  email: 'Email',
  push: 'Browser',
  // The key stays 'discord' (stored prefs, the server's channel); the K// Bot that sends these DMs is on Fluxer now,
  // as kryo.to's own label (messages notifications.channel.discord) says.
  discord: 'Fluxer',
}

/**
 * The types email is allowed to carry.
 *
 * Email is deliberately not a general notification channel. The mailbox behind
 * it is an ordinary Proton account, not a bulk sender, so its budget is spent
 * on the mail that has to arrive: address verification, password resets, and
 * the security alerts below. A request going cold is worth a bell, a push and a
 * Fluxer DM; it is not worth a slice of the sending limit that a locked-out
 * person's password reset depends on.
 *
 * Enforced on read and write in `normalizeChannels`, so a preference row stored
 * back when email was general cannot resurrect it.
 */
export const EMAIL_TYPES = ['account.security'] as const

export function isChannelAllowed(
  type: NotificationType,
  channel: NotificationChannel,
): boolean {
  if (channel !== 'email') return true
  return (EMAIL_TYPES as readonly string[]).includes(type)
}

export const NOTIFICATION_TYPES = [
  'request.queued',
  'request.claimed',
  'request.in_review',
  'request.fulfilled',
  'request.declined',
  'request.reopened',
  'request.cold',
  'request.on_hold',
  'request.backed',
  'request.boost',
  'comment.reply',
  'comment.moved',
  'game.writeup',
  'mention',
  'reaction',
  'kryos.gift',
  'writeup.top',
  'collection.invite',
  'suggestion.resolved',
  'friend.request',
  'friend.accepted',
  'collection.updated',
  'support.replied',
  'moderation.removed',
  'blog.published',
  'changelog.released',
  'site.announcement',
  'signal.refilled',
  'tester.application',
  'tester.lead',
  'tester.verdict',
  'tester.assigned',
  'contributor.update',
  'tester.retest',
  'tester.points',
  'tester.perk_expiring',
  'badge.review',
  'art.review',
  'art.activity',
  'upload.takeover',
  'upload.broken',
  'upload.tested',
  'supporter.expiring',
  'supporter.claim',
  'api.key',
  'account.security',
  'staff.api.key',
  'staff.support.opened',
  'staff.support.replied',
  'staff.support.assigned',
  'staff.mentions.limited',
  'staff.game.review',
  'staff.test.verdict',
  'staff.tester.application',
  'staff.tester.lead',
  'staff.team.application',
  'team.application',
  'staff.request.priority',
  'staff.request.rerequest',
  'staff.game.broken',
  'staff.preview.report',
  'staff.hubcap.key',
  'preview.invite',
  'preview.report',
  'infra.renewal',
] as const

export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

export function isNotificationType(value: unknown): value is NotificationType {
  return (
    typeof value === 'string' &&
    (NOTIFICATION_TYPES as readonly string[]).includes(value)
  )
}

export function isNotificationChannel(value: unknown): value is NotificationChannel {
  return (
    typeof value === 'string' &&
    (NOTIFICATION_CHANNELS as readonly string[]).includes(value)
  )
}

export type NotificationTypeMeta = {
  label: string
  description: string
  /** Grouping in the settings grid. */
  group: 'Your requests' | 'News' | 'Community' | 'Testing' | 'Account' | 'Staff'
  /** Channels switched on for a new account. */
  defaults: NotificationChannel[]
  /**
   * Channels that cannot be switched off. Only used where silence would be
   * actively harmful - an account takeover you never hear about.
   */
  forced?: NotificationChannel[]
  /**
   * Nothing sends it any more (votes, signal and cold requests went with the
   * public board, requests/0032). Kept so old notifications still render;
   * left out of the settings.
   */
  retired?: true
}

export const NOTIFICATION_META: Record<NotificationType, NotificationTypeMeta> = {
  'staff.support.opened': { label: 'New support tickets', description: 'A member opens a ticket.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.support.replied': { label: 'Support needs a reply', description: 'A member replies or reopens a ticket.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.support.assigned': { label: 'Assigned tickets', description: 'A ticket is assigned to you.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.mentions.limited': { label: 'Mention limits', description: 'An account keeps going over the mention limits.', group: 'Staff', defaults: ['inapp'] },
  'staff.game.review': { label: 'Games awaiting review', description: 'A game or proposed update needs a decision.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.test.verdict': { label: 'Tester verdicts', description: 'A tester submits a result for confirmation.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.tester.application': { label: 'Tester applications', description: 'A new application needs a decision.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.tester.lead': { label: 'Test leads', description: 'A tester applies to lead, or a lead goes quiet.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.team.application': { label: 'Team applications', description: 'Somebody applied for a team role, on kryo.to or Fluxer.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.api.key': { label: 'API key requests', description: 'Somebody asks for an API key. Only an owner can approve one.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.request.priority': { label: 'Priority requests', description: 'A supporter starts a priority or one-day delivery request.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.request.rerequest': { label: 'Declined requests asked for again', description: 'Somebody explains why a declined game should be looked at again.', group: 'Staff', defaults: ['inapp'] },
  'staff.game.broken': { label: 'Confirmed broken games', description: 'A confirmed report needs a working build.', group: 'Staff', defaults: ['inapp', 'push'] },
  'staff.hubcap.key': { label: 'Your Hubcap key', description: 'Your key in the shared Hubcap pool expires in two days, or has stopped working.', group: 'Staff', defaults: ['inapp', 'push'] },
  'infra.renewal': { label: 'Server renewals', description: 'A server on the infra dashboard renews in a week, and again two days before.', group: 'Staff', defaults: ['inapp', 'push'] },
  'request.queued': {
    label: 'Your request hits its threshold',
    description: 'Enough people backed it that it entered the queue.',
    group: 'Your requests',
    defaults: ['inapp', 'push', 'discord'],
    retired: true,
  },
  'friend.request': {
    label: 'Someone sends you a friend request',
    description: 'Accept or decline it in Friends & chat on kryo.to, Kryoto Desktop or Kryoto Mobile.',
    group: 'Community',
    defaults: ['inapp', 'push'],
  },
  'friend.accepted': {
    label: 'Someone accepts your friend request',
    description: 'You are friends now.',
    group: 'Community',
    defaults: ['inapp', 'push'],
  },
  'request.claimed': {
    label: 'Somebody starts on your request',
    description: 'An uploader picked it up to build. Not built yet.',
    group: 'Your requests',
    defaults: ['inapp', 'push'],
  },
  'request.in_review': {
    label: 'Your request has been built',
    description:
      'Someone finished it and it is with a reviewer or the game testers. Not downloadable yet.',
    group: 'Your requests',
    // On-site only by default. The delivered notification is the one worth
    // interrupting somebody for, and firing a push for each of two steps
    // teaches people to ignore the second one.
    defaults: ['inapp'],
  },
  'request.fulfilled': {
    label: 'Your request is delivered',
    description: 'The game you asked for is on the site.',
    group: 'Your requests',
    defaults: ['inapp', 'push', 'discord'],
  },
  'request.declined': {
    label: 'Your request is declined',
    description: 'Staff declined it, with a reason. It stays under your requests.',
    group: 'Your requests',
    defaults: ['inapp', 'push', 'discord'],
  },
  'request.reopened': {
    label: 'A declined request comes back',
    description: 'One you asked for is back on our list, or asked for again and accepted.',
    group: 'Your requests',
    defaults: ['inapp', 'push', 'discord'],
  },
  'request.cold': {
    label: 'Your request goes cold',
    description: 'Its heat decayed away and it dropped off the live board.',
    group: 'Your requests',
    defaults: ['inapp', 'push', 'discord'],
    retired: true,
  },
  'request.on_hold': {
    label: 'Your request has to wait',
    description: 'It waits for its release, for files, or for a way past its DRM. It stays on our list.',
    group: 'Your requests',
    defaults: ['inapp', 'push'],
  },
  'request.backed': {
    label: 'Someone backs your request',
    description:
      'Each new backer. Chatty on a popular request, so this is on-site only by default.',
    group: 'Your requests',
    defaults: ['inapp'],
    retired: true,
  },
  'request.boost': {
    label: 'Requests looking for a boost',
    description: 'A request asks for help when you have at least five signal left. At most once a day.',
    group: 'News',
    defaults: ['inapp', 'push', 'discord'],
    retired: true,
  },
  'comment.reply': {
    label: 'Someone replies to you',
    description: 'A reply to one of your comments.',
    group: 'Community',
    defaults: ['inapp', 'push'],
  },
  'comment.moved': {
    label: 'Staff move your comment to write-ups',
    description: 'A long comment of yours fit the Write-ups section better, so staff moved it there with its replies.',
    group: 'Community',
    defaults: ['inapp'],
  },
  'game.writeup': {
    label: 'New write-ups on your games',
    description: 'Somebody writes up a game in your library. One at a time per game, until you read it.',
    group: 'Community',
    defaults: ['inapp'],
  },
  mention: {
    label: 'Someone mentions you',
    description: 'Your @name in a comment, a profile, a request or a chat. Once for each thing they write.',
    group: 'Community',
    defaults: ['inapp', 'push'],
  },
  reaction: {
    label: 'Someone reacts to what you made',
    description: 'A reaction on your comment, post, collection, profile, request or art. Once per person per thing, gathered into one.',
    group: 'Community',
    defaults: ['inapp'],
  },
  'kryos.gift': {
    label: 'Someone gives you Kryos',
    description: 'Another player sends you Kryos, with their note if they wrote one.',
    group: 'Community',
    defaults: ['inapp', 'push'],
  },
  // Arrives in the reactions' row (lib/reactions-db.ts tellTopWriteup); this is only whether, and where.
  'writeup.top': {
    label: "Your write-up is the week's top one",
    description: 'Your write-up has the most reactions on Kryoto this week. At most once a week per write-up, in the same row as your reactions.',
    group: 'Community',
    defaults: ['inapp'],
  },
  'suggestion.resolved': {
    label: 'Staff decide on your suggestion',
    description: 'A suggestion you posted in the Fluxer community is approved, turned down or marked a duplicate.',
    group: 'Community',
    defaults: ['inapp', 'push', 'discord'],
  },
  'collection.invite': {
    label: 'Someone invites you to a collection',
    description: 'An invitation to add games to a list with them.',
    group: 'Community',
    defaults: ['inapp', 'push'],
  },
  'collection.updated': {
    label: 'A collection you follow gets new games',
    description: 'One at a time: no more until you read it or open the collection, however many games are added.',
    group: 'Community',
    defaults: ['inapp', 'push'],
  },
  'moderation.removed': {
    label: 'Staff removed something of yours',
    description: 'A comment, or part of your profile, broke the rules: what it was and why.',
    group: 'Account',
    // Always on site: somebody whose picture or comment went has to be able to find out why.
    defaults: ['inapp', 'push'],
    forced: ['inapp'],
  },
  'support.replied': {
    label: 'Support replies to your ticket',
    description: 'An answer on a ticket you opened.',
    group: 'Account',
    // On by default across every channel, and this is the one place that is
    // clearly right: you asked us a question. An answer you never see is the
    // same as no answer, and for an account with no email this is the ONLY way
    // a reply can arrive at all.
    defaults: ['inapp', 'push', 'discord'],
  },
  'blog.published': {
    label: 'New blog post',
    description: 'Site news and write-ups as they go live.',
    group: 'News',
    defaults: ['inapp'],
  },
  'changelog.released': {
    label: 'Site updates',
    description: 'What shipped in each release.',
    group: 'News',
    defaults: ['inapp'],
  },
  'site.announcement': {
    label: 'Announcements',
    description: 'News from the Kryoto team, like a new donation goal. Rare.',
    group: 'News',
    defaults: ['inapp', 'push'],
  },
  'signal.refilled': {
    label: 'Your signal refills',
    description: 'The weekly reminder that you have votes to spend again.',
    group: 'News',
    defaults: [],
    retired: true,
  },
  'team.application': {
    label: 'Your team application',
    description: 'An owner accepted or declined your application for a role.',
    group: 'Account',
    defaults: ['inapp', 'push', 'discord'],
  },
  'tester.application': {
    label: 'Your tester application',
    description: 'Staff approved or turned down your application to the game tester team.',
    group: 'Testing',
    defaults: ['inapp', 'push', 'discord'],
  },
  'tester.lead': {
    label: 'Test lead',
    description: 'You can apply to be a test lead, an admin answered, or you were made or removed as one.',
    group: 'Testing',
    defaults: ['inapp', 'push', 'discord'],
  },
  'tester.verdict': {
    label: 'Your reports were reviewed',
    description: 'A report you sent was accepted, turned down, taken back, or has a question for you; an edit was accepted or not.',
    group: 'Testing',
    defaults: ['inapp', 'push'],
  },
  'contributor.update': {
    label: 'Your game updates',
    description: 'Staff accepted or turned down a newer build you offered of a game.',
    group: 'Testing',
    defaults: ['inapp', 'push'],
  },
  'tester.assigned': {
    label: 'Games suggested to you',
    description: 'A new build was spread over the team and some of it is yours: one line per batch, not one per game.',
    group: 'Testing',
    defaults: ['inapp', 'push', 'discord'],
  },
  'tester.retest': {
    label: 'A game you tested has a new build',
    description: 'Your report was on an older build, so it could use a fresh test. Once per game.',
    group: 'Testing',
    defaults: ['inapp'],
  },
  'tester.points': {
    label: 'Your reputation changed',
    description: 'Points added or taken away, with the reason.',
    group: 'Testing',
    defaults: ['inapp'],
  },
  'tester.perk_expiring': {
    label: 'A perk is about to run out',
    description: 'Three days before something you bought with Kryos expires.',
    group: 'Testing',
    defaults: ['inapp'],
  },
  'badge.review': {
    label: 'Your custom badge was reviewed',
    description: 'Staff approved or turned down the badge you asked for.',
    group: 'Testing',
    defaults: ['inapp', 'push'],
  },
  'staff.preview.report': {
    label: 'Preview reports',
    description: 'Somebody sends a bug report or a suggestion from the Kryoto Preview.',
    group: 'Staff',
    defaults: ['inapp', 'push'],
  },
  'preview.invite': {
    label: 'Kryoto Preview invites',
    description: 'Staff invite you to try the next update early.',
    group: 'Testing',
    defaults: ['inapp', 'push', 'discord'],
  },
  'preview.report': {
    label: 'Your preview reports',
    description: 'Staff accepted, fixed or turned down a bug report or suggestion you sent.',
    group: 'Testing',
    defaults: ['inapp', 'push'],
  },
  'art.review': {
    label: 'Your art was reviewed',
    description: 'Staff put art you sent in the catalog, turned it down or took it down, with the reason.',
    group: 'Community',
    defaults: ['inapp', 'push'],
  },
  'art.activity': {
    label: 'Votes and comments on your art',
    description: 'Your art gets its first vote and each milestone after, a comment, or is featured on the site.',
    group: 'Community',
    defaults: ['inapp', 'push'],
  },
  'upload.takeover': {
    label: 'Somebody takes over your upload',
    description: 'Staff published a game you were building, or had submitted, in your place.',
    group: 'News',
    defaults: ['inapp', 'push', 'discord'],
  },
  'upload.broken': {
    label: 'A game you added is reported broken',
    description: 'A game tester or players found it does not work. Staff also get it on their todo board.',
    group: 'Testing',
    defaults: ['inapp', 'push', 'discord'],
  },
  'upload.tested': {
    label: 'A tester reviews your upload',
    description: 'A tester submits a working or broken verdict. Staff still need to confirm it.',
    group: 'Testing',
    defaults: ['inapp', 'push'],
  },
  'supporter.expiring': {
    label: 'Your supporter perks are running out',
    description: 'A few days before your perks end, with how to keep them.',
    group: 'Account',
    defaults: ['inapp', 'push', 'discord'],
  },
  'supporter.claim': {
    label: 'Your donation claim is answered',
    description: 'Staff credit a donation you told us about, or turn it down and say why.',
    group: 'Account',
    defaults: ['inapp', 'push'],
  },
  'api.key': {
    label: 'Your API key is approved',
    description: 'The key you asked for starts working.',
    group: 'Account',
    defaults: ['inapp', 'push'],
  },
  'account.security': {
    label: 'Security alerts',
    description:
      'Password changes, email changes, and new sign-ins. Email cannot be switched off.',
    group: 'Account',
    defaults: ['inapp', 'email'],
    forced: ['email'],
  },
}

export const NOTIFICATION_GROUPS: NotificationTypeMeta['group'][] = [
  'Your requests',
  'News',
  'Community',
  'Testing',
  'Account',
  'Staff',
]

/** The channel set a type falls back to when the account has no row for it. */
export function defaultChannelsFor(type: NotificationType): NotificationChannel[] {
  // Linking Fluxer or Discord is not consent to receive DMs. Enable them in settings.
  return NOTIFICATION_META[type].defaults.filter((channel) => channel !== 'discord')
}

/**
 * Reconcile a stored preference with the rules: add back what is forced, drop
 * what the type is not allowed to use.
 *
 * Called on both write and read. On write so a crafted request can neither drop
 * a forced channel nor smuggle email onto a type that may not have it, and on
 * read so rows written under the old rules still behave correctly - which is
 * what retires the email channel from every account without a migration.
 */
export function normalizeChannels(
  type: NotificationType,
  channels: NotificationChannel[],
): NotificationChannel[] {
  const forced = NOTIFICATION_META[type].forced ?? []
  const set = new Set<NotificationChannel>([...channels, ...forced])
  // Keep the canonical order so stored arrays compare equal.
  return NOTIFICATION_CHANNELS.filter(
    (c) => set.has(c) && isChannelAllowed(type, c),
  )
}

export function isForced(
  type: NotificationType,
  channel: NotificationChannel,
): boolean {
  return (NOTIFICATION_META[type].forced ?? []).includes(channel)
}

export type NotificationPrefs = Record<NotificationType, NotificationChannel[]>

export function defaultPrefs(): NotificationPrefs {
  return Object.fromEntries(
    NOTIFICATION_TYPES.map((t) => [t, defaultChannelsFor(t)]),
  ) as NotificationPrefs
}

// ---- The notification itself ----------------------------------------------

export type Notification = {
  id: string
  type: NotificationType
  title: string
  body: string
  url: string | null
  image: string | null
  readAt: string | null
  createdAt: string
  /**
   * Already shown as a system notification somewhere (a browser push, Kryoto
   * Desktop or Mobile): the other devices leave it in the list and stay quiet.
   */
  shown?: boolean
}

