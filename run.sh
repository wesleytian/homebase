#!/bin/bash
# Serves the built app (dist/) at http://localhost:5173. Kept running by launchd
# (~/Library/LaunchAgents/com.wesleytian.homebase.plist). After code changes: yarn build.
cd "$(dirname "$0")"
exec /Library/Frameworks/Python.framework/Versions/3.13/bin/python3 -m http.server 5173 --bind 127.0.0.1 --directory dist
