#!/bin/sh
cd "$(dirname "$0")" || exit 1
for p in python3 /opt/homebrew/bin/python3 /usr/local/bin/python3; do
  if "$p" -c 'import sys; sys.exit(sys.version_info < (3, 9))' >/dev/null 2>&1; then
    exec "$p" veille.py "$@"
  fi
done
echo "Python 3.9 ou plus récent est nécessaire. La page de téléchargement va s'ouvrir."
open "https://www.python.org/downloads/"
