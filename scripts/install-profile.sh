#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
src=containers/media-worker/profiles/vicevault-m0
dst=/etc/apparmor.d/vicevault-m0
/usr/sbin/apparmor_parser -Q -T "$src"
systemctl is-enabled --quiet apparmor.service || { echo "Verificare apparmor.service prima dell'installazione" >&2; exit 1; }
if [ -L "$dst" ] || [ -e "$dst" ]; then
    [ ! -L "$dst" ] && [ -f "$dst" ] && cmp -s "$src" "$dst" || {
        echo "Profilo esistente differente, installazione interrotta" >&2
        exit 1
    }
else
    stage=$(sudo mktemp -d /etc/apparmor.d/.vicevault.XXXXXXXX)
    trap 'sudo rm -f -- "$stage/profile"; sudo rmdir -- "$stage"' EXIT
    sudo install -m 0644 -o root -g root "$src" "$stage/profile"
    sudo /usr/sbin/apparmor_parser -Q -T "$stage/profile"
    sudo ln -T "$stage/profile" "$dst"
fi
sudo /usr/sbin/apparmor_parser -r -T "$dst"
sudo grep -Fx 'vicevault-m0 (enforce)' /sys/kernel/security/apparmor/profiles
