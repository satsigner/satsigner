# Contributing

Contributions are welcome. Check open [GitHub issues](https://github.com/satsigner/satsigner/issues) or discuss larger changes first so work does not overlap.

## Setup

Follow [DEVELOPMENT.md](DEVELOPMENT.md) to install dependencies and run the app. Read [AGENTS.md](AGENTS.md) for code style, architecture rules, and security constraints.

## Workflow

1. Branch from `master`.
2. Keep changes focused on one task. Add unit tests for new behavior or bug fixes.
3. Run checks before committing:

   ```bash
   pnpm run check
   pnpm --filter @satsigner/mobile typecheck
   pnpm --filter @satsigner/mobile test:unit
   ```

4. Write clear, conventional commit messages in plain language (for example, `fix: skip re-encryption when PIN is unchanged`).
5. Open a pull request against `master`. Explain the problem in a sentence or two, then how you fixed it.

### Contributing over ngit

The repository is also mirrored over [ngit](https://ngit.dev/). To submit a pull request over ngit, push a branch named `pr/<name>` using `ngit` or the local release console (`pnpm --dir tools/release dev`, see [tools/release/README.md](tools/release/README.md)).

## Security issues

Do not open a public issue for security vulnerabilities. Follow [SECURITY.md](SECURITY.md).

## Community

- [GitHub Issues](https://github.com/satsigner/satsigner/issues)
- [Nostr](https://njump.me/npub1dhfmwt3jtknnswe8tmh3cesnrwjxvsexu93tcps9yagfkn3n4epsa3d8yn)
- [Matrix](https://matrix.to/#/%23satsigner-contributors%3Amatrix.org)
