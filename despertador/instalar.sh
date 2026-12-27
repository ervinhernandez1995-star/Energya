#!/data/data/com.termux/files/usr/bin/bash
# Instala el despertador ENERGYA en Termux. Uso: bash i.sh <MAC> <broadcast> <commit>
exec </dev/null
MAC="$1"; BC="$2"; REF="${3:-pc-control}"
U="https://raw.githubusercontent.com/ervinhernandez1995-star/Energya/$REF/despertador"
echo "== ENERGYA: instalando despertador (MAC $MAC, broadcast $BC)"
termux-wake-lock
export DEBIAN_FRONTEND=noninteractive
OP="-y -o Dpkg::Options::=--force-confnew -o Dpkg::Options::=--force-confdef"
apt-get update -y
apt-get $OP full-upgrade
apt-get $OP install python procps
curl -fsSL "$U/despertador.py" -o ~/despertador.py || { echo "== FALLO: no pude bajar el despertador"; exit 1; }
printf '{"mac": "%s", "destinos": ["255.255.255.255", "%s"]}\n' "$MAC" "$BC" > ~/despertador.json
cat > ~/vigia.sh <<'EOS'
#!/data/data/com.termux/files/usr/bin/sh
# si el despertador se cae, lo vuelve a levantar
while true; do python ~/despertador.py >> ~/despertador_salida.log 2>&1; sleep 10; done
EOS
mkdir -p ~/.termux/boot
cat > ~/.termux/boot/10-energya.sh <<'EOS'
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
pgrep -f vigia.sh >/dev/null || nohup sh ~/vigia.sh >/dev/null 2>&1 &
EOS
chmod +x ~/.termux/boot/10-energya.sh ~/vigia.sh
pkill -f vigia.sh; pkill -f despertador.py; sleep 1
sh ~/.termux/boot/10-energya.sh
sleep 12
if pgrep -f despertador.py >/dev/null; then echo "== DESPERTADOR LISTO"; tail -4 ~/despertador.log; else echo "== FALLO"; tail -20 ~/despertador_salida.log; fi
