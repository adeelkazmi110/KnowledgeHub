
# KnowledgeHub — Development Workflow

## 1. Branching Strategy

Initially, the project uses:

- main: Stable and production-ready code.
- feature/*: Individual feature development.

## 2. Feature Development Cycle

1. Update local main.
2. Create a feature branch.
3. Understand requirements.
4. Discuss architecture.
5. Implement the feature.
6. Review code changes.
7. Run automated tests.
8. Commit changes.
9. Push the feature branch.
10. Create a Pull Request.
11. Review automated checks.
12. Merge after approval.

## 3. Git Commands

Update main:

```bash
git switch main
git pull origin main
```

Create a feature branch:

```bash
git switch -c feature/feature-name
```

Check working tree:

```bash
git status
```

Stage changes:

```bash
git add .
```

Commit changes:

```bash
git commit -m "docs: add project documentation"
```

Push branch:

```bash
git push -u origin feature/feature-name
```

## 4. Commit Convention

Use conventional commit prefixes:

- feat: New functionality
- fix: Bug fixes
- docs: Documentation
- refactor: Code restructuring
- test: Tests
- chore: Maintenance
- ci: CI/CD changes

Example:

```bash
git commit -m "docs: add project architecture"
```

## 5. Pull Request Rules

Every feature should be submitted through a Pull Request.

A Pull Request should include:

- Description of changes
- Reason for changes
- Testing performed
- Relevant documentation updates
- Known limitations

## 6. Code Quality

Before merging:

- Check formatting and linting.
- Check TypeScript types.
- Run relevant tests.
- Review changed files.
- Verify CI checks.

## 7. Security

- Never commit credentials.
- Never commit real environment files.
- Use environment variables.
- Store deployment secrets in GitHub Actions secrets.