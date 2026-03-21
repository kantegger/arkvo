---
title: Data & Backup
summary: Where data is stored and how to back up
---

## Where Is My Data

All Arkvo data is stored locally:

| Content | Location |
|---------|----------|
| Database | `%APPDATA%\Arkvo\db` |
| Configuration | `%APPDATA%\Arkvo\` |
| Auth Keys | `%APPDATA%\Arkvo\secrets\` |

Your data stays entirely on your own computer and is never uploaded to any cloud service.

## Backup

### Manual Backup

1. Close Arkvo
2. Copy the entire `%APPDATA%\Arkvo` directory to a safe location
3. Restart Arkvo

### Restoring a Backup

1. Close Arkvo
2. Replace the `%APPDATA%\Arkvo` directory with your backup
3. Restart Arkvo

## Resetting Data

If you need a completely fresh start:

1. Close Arkvo
2. Delete the `%APPDATA%\Arkvo` directory
3. Restart Arkvo — it will automatically initialize a new database

**Warning:** This deletes all companies, Agents, tasks, and history data permanently and cannot be undone.

## Upgrading Versions

When installing a new version, Arkvo automatically migrates the database structure. Your data is preserved.

If you encounter issues after upgrading, see the [Installation Issues](installation) page.
