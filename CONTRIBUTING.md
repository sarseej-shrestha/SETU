# Local development

Install the locked frontend with `npm ci`. Run `npm test`, `npm run typecheck`, `npm run format:check` and `npm run build`. For browser verification, start `npm run dev` and run `npm run test:e2e` in a second terminal with the running origin in `SETU_URL`.

Open [the task register](docs/vault/02-Delivery/03-Task-Register.md) before branching from the tested December integration head. Review staged changes, preserve untracked exercise media and record exact command outcomes. Validate vault edits with `python3 docs/vault/validate_vault.py` and `python3 -m unittest discover -s docs/vault`.
