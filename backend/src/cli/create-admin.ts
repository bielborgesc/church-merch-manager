import { z } from 'zod';
import { ManageUsersUseCase } from '../modules/auth/application/manage-users.use-case.js';
import { UserRepository } from '../modules/auth/application/ports/user-repository.js';
import { MAX_PASSWORD_LENGTH } from '../modules/auth/domain/password-policy.js';
import { EnsureCampaignUseCase } from '../modules/campaign/application/ensure-campaign.use-case.js';
import { runCommand } from './run-command.js';

/** The first admin's password guards everything: a bit longer than the users' minimum. */
const MIN_ADMIN_PASSWORD_LENGTH = 12;

const seedSchema = z.object({
  SEED_ADMIN_NAME: z.string().trim().min(2, 'SEED_ADMIN_NAME is required'),
  SEED_ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email('SEED_ADMIN_EMAIL must be an e-mail')),
  SEED_ADMIN_PASSWORD: z
    .string()
    .min(MIN_ADMIN_PASSWORD_LENGTH, `SEED_ADMIN_PASSWORD must have ${MIN_ADMIN_PASSWORD_LENGTH}+ characters`)
    .max(MAX_PASSWORD_LENGTH),
});

/**
 * npm run seed:admin — creates the first admin from the environment (there is no
 * default password) and an empty campaign to configure. Refuses when an admin exists:
 * from then on, users are created on the API by an admin.
 */
await runCommand(async (app) => {
  const parsed = seedSchema.safeParse(process.env);
  if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join('; '));
  const { SEED_ADMIN_NAME, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = parsed.data;

  if ((await app.get(UserRepository).countActiveAdmins()) > 0) {
    throw new Error('An admin already exists. Create other users through the API.');
  }
  await app.get(ManageUsersUseCase).create({ name: SEED_ADMIN_NAME, email: SEED_ADMIN_EMAIL, role: 'admin', password: SEED_ADMIN_PASSWORD });
  const { created } = await app.get(EnsureCampaignUseCase).execute();

  console.log(`Admin created. ${created ? 'An empty campaign was created for you to configure.' : ''}`);
  console.log('Remove SEED_ADMIN_PASSWORD from the environment now.');
});
