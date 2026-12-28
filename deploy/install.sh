#!/bin/bash
# One-time installation on Debian. Invoke only from the verified deployment directory.
set -euo pipefail
test "$(id -u)" = 0
test -f /etc/nginx/sites-available/officialbench
getent passwd www-data >/dev/null
for path in /usr/local/lib/feelstarship /etc/systemd/system/feelstarship.{service,timer} /etc/officialbench/feelstarship.conf /var/lib/feelstarship; do
  test ! -e "$path" || { echo "Already exists: $path"; exit 1; }
done
install -d -m755 /usr/local/lib/feelstarship
install -m644 pull.py /usr/local/lib/feelstarship/
install -m644 feelstarship.service feelstarship.timer /etc/systemd/system/
install -m644 game.conf /etc/officialbench/feelstarship.conf
systemctl daemon-reload
systemctl start feelstarship.service
sha256sum /var/lib/feelstarship/index.html
