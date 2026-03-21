---
title: Installation Issues
summary: Startup failures, port conflicts, and other common problems
---

## "Arkvo cannot be closed" during installation

A previous Arkvo instance or its built-in database process didn't exit properly.

**Solution:** Open Task Manager, search for `Arkvo` or `postgres` processes, end them, then retry the installation.

## White screen or endless loading after launch

The built-in database is initializing. First launch may take 1-2 minutes. If it's unresponsive for more than 5 minutes:

1. Close Arkvo
2. Delete the database directory to reinitialize: `%APPDATA%\Arkvo\db`
3. Restart Arkvo

## "Failed to start" error on launch

Usually a database migration issue. Try:

1. Make sure you have the latest version installed
2. If upgrading from an older version, uninstall the old version before installing the new one
3. If it still fails, delete the `%APPDATA%\Arkvo` directory and restart (this will erase all data)

## Port Conflict

Arkvo uses port 3100 by default. If that port is in use, check if another program is using it or if another Arkvo instance is running.

## Installation progress bar is not linear

This is normal. Different stages of the installation take varying amounts of time. The progress bar shows installation step progress, not actual time progress.
