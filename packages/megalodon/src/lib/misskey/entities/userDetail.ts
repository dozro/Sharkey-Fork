import type { Emoji } from './emoji.js';
import type { Note } from './note.js';

export interface UserDetail {
	id: string
	name: string
	username: string
	host: string | null
	avatarUrl: string | null
	avatarColor: string
	isAdmin: boolean
	isModerator: boolean
	isBot: boolean
	isCat: boolean
	speakAsCat: boolean
	emojis: Array<Emoji> | { [key: string]: string }
	createdAt: string
	bannerUrl: string | null
	uri: string
	bannerColor: string
	isLocked: boolean
	isSilenced: boolean
	isSuspended: boolean
	description: string
	followersCount: number
	followingCount: number
	notesCount: number
	avatarId: string
	bannerId: string
	pinnedNoteIds: Array<string>
	pinnedNotes: Array<Note>
}
