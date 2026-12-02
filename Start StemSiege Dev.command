#!/bin/bash
# Double-click me (Mac): starts the live preview + auto-publish to GitHub.
cd "$(dirname "$0")"
exec python3 tools/dev.py
