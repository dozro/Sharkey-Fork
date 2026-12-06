/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import type { MiUser } from '@/models/User.js';
import type { UsersRepository, UserProfilesRepository, MiMeta } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { secureRndstr } from '@/misc/secure-rndstr.js';
import { RoleService } from '@/core/RoleService.js';
import { isSystemAccount } from '@/misc/is-system-account.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { InternalEventService } from '@/global/InternalEventService.js';
import { UserAuthService } from '@/core/UserAuthService.js';

export const meta = {
	tags: ['admin'],

	requireCredential: true,
	requireModerator: true,
	kind: 'write:admin:reset-password',

	errors: {
		noSuchUser: {
			message: 'No such user.',
			code: 'NO_SUCH_USER',
			id: 'ccafc7fe-5074-4edd-9dc0-8ef9ef6a701d',
		},
		accessDenied: {
			message: 'Access denied.',
			code: 'ACCESS_DENIED',
			id: 'cda8f8ce-89a6-4f92-8055-33bbe0c1464d',
		},
	},

	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			password: {
				type: 'string',
				optional: false, nullable: false,
				minLength: 8,
				maxLength: 8,
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		userId: { type: 'string', format: 'misskey:id' },
	},
	required: ['userId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.meta)
		private serverSettings: MiMeta,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private moderationLogService: ModerationLogService,
		private readonly roleService: RoleService,
		private readonly internalEventService: InternalEventService,
		private readonly userAuthService: UserAuthService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const user = await this.usersRepository.findOneBy({ id: ps.userId });

			if (user == null) {
				throw new ApiError(meta.errors.noSuchUser);
			}

			if (!await this.isAllowed(me, user)) {
				throw new ApiError(meta.errors.accessDenied);
			}

			const passwd = secureRndstr(8);

			// Generate hash of password
			const hash = await this.userAuthService.hashPassword(passwd);

			await this.userProfilesRepository.update({
				userId: user.id,
			}, {
				password: hash,
			});
			await this.internalEventService.emit('updateUserProfile', { userId: user.id, keys: ['password'] });

			await this.moderationLogService.log(me, 'resetPassword', {
				userId: user.id,
				userUsername: user.username,
				userHost: user.host,
			});

			return {
				password: passwd,
			};
		});
	}

	// root can reset anyone's password, admins can reset mods' and
	// normal users', mods can reset normal users'
	async isAllowed(me: MiUser, user: MiUser): Promise<boolean> {
		// nobody can reset a system account's password
		if (isSystemAccount(user)) return false;

		const meIsRoot = me.id === this.serverSettings.rootUserId;
		const userIsRoot = user.id === this.serverSettings.rootUserId;
		const meIsAdmin = await this.roleService.isAdministrator(me);
		const userIsAdmin = await this.roleService.isAdministrator(user);
		// me is always at least mod (because requireModerator:true), no
		// need to check
		const userIsMod = await this.roleService.isModerator(user);

		// root, admins, mods can always reset their own password
		if (me.id === user.id) return true;

		// root can reset anyone's password
		if (meIsRoot) return true;
		// but nobody else can reset root's
		if (userIsRoot) return false;

		// admins can reset admins+mods+normals
		if (meIsAdmin) return true;

		// at this point, we know that me!=user, neither is root, me is
		// not admin (but is mod)

		// mods can only reset normals
		return !(userIsMod || userIsAdmin);
	}
}
