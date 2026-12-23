# Neon backup (daily pg_dump, encrypted)

The workflow `.github/workflows/neon-backup.yml` runs every day at 03:17 UTC (and by hand) and keeps the last 30 days as the artifact `neon-backup`. The file is encrypted with `age`: the repository holds only the public key, so a leaked artifact is useless without the private key.

## Steps for the owner (nothing is created automatically)

1. Install age (`winget install FiloSottile.age` or https://github.com/FiloSottile/age) and make a key pair: `age-keygen -o backup-key.txt`. Keep `backup-key.txt` (the private key) in a password manager, never in the repository.
2. Repository variable (Settings, Secrets and variables, Actions, Variables): `BACKUP_AGE_PUBLIC_KEY` = the line `age1...` printed by age-keygen.
3. Repository secret (same page, Secrets): `NEON_DATABASE_URL` = the connection string of Neon (read-only role is enough). Use the direct (not pooled) host.
4. Run the workflow once from the Actions tab (Neon backup, Run workflow) and check that the artifact appears.
5. Restore: download the artifact, `age -d -i backup-key.txt neon-YYYYMMDD.dump.age > neon.dump`, then `pg_restore --no-owner -d <new database url> neon.dump`.

Until the secret and the variable exist the job exits quietly (green).
