import { BookOpen, Boxes, Coffee, Compass, EyeOff, Flame, Ghost, Globe, Hammer, Heart, Hourglass, ListChecks, Map, MessageSquare, Puzzle, ScrollText, Shield, Skull, Timer, Users, type PixelIcon } from '@/ui/pixel-icons'

/**
 * A small mark in front of the genres kryo.to's catalog carries, from
 * Kryoto's own pixel icons. A genre with no fitting icon has none: new pixel
 * art is drawn in kryo.to's module and arrives here by sync (sync:pixel-icons).
 */
const BY_GENRE: Record<string, PixelIcon> = {
  adventure: Compass,
  casual: Coffee,
  rpg: ScrollText,
  strategy: Map,
  sandbox: Boxes,
  horror: Skull,
  'visual novel': BookOpen,
  puzzle: Puzzle,
  'open world': Globe,
  crafting: Hammer,
  'survival horror': Ghost,
  idle: Hourglass,
  soulslike: Flame,
  fighting: Shield,
  'interactive fiction': MessageSquare,
  'life sim': Heart,
  mmo: Users,
  'real-time strategy': Timer,
  management: ListChecks,
  stealth: EyeOff,
}

/** The genre's icon, case-insensitive; null for a genre without one. */
export function genreIcon(name: string): PixelIcon | null {
  return BY_GENRE[name.trim().toLowerCase()] ?? null
}

/** The icon drawn in front of a genre's name, or nothing. */
export function GenreIcon({ genre, className = 'size-3 shrink-0' }: { genre: string; className?: string }) {
  const Icon = genreIcon(genre)
  return Icon ? <Icon className={className} aria-hidden /> : null
}
