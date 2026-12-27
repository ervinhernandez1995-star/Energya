#!/data/data/com.termux/files/usr/bin/bash
# Instala el despertador ENERGYA en Termux. Uso: bash instalar.sh <MAC> <broadcast>
MAC="$1"; BC="$2"
U=https://raw.githubusercontent.com/ervinhernandez1995-star/Energya/pc-control/despertador
echo "== ENERGYA: instalando despertador (MAC $MAC, broadcast $BC)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get -y -o Dpkg::Options::=--force-confnew -o Dpkg::Options::=--force-confdef full-upgrade
apt-get -y -o Dpkg::Options::=--force-confnew install python
curl -fsSL "$U/despertador.py" -o ~/despertador.py
printf '{"mac": "%s", "destinos": ["255.255.255.255", "%s"]}\n' "$MAC" "$BC" > ~/despertador.json
mkdir -p ~/.termux/boot
cat > ~/.termux/boot/10-despertador.sh <<'EOS'
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
pgrep -f despertador.py >/dev/null || nohup python ~/despertador.py >> ~/despertador_salida.log 2>&1 &
EOS
chmod +x ~/.termux/boot/10-despertador.sh
sh ~/.termux/boot/10-despertador.sh
sleep 3
if pgrep -f despertador.py >/dev/null; then echo "== DESPERTADOR LISTO ✅"; tail -3 ~/despertador.log; else echo "== FALLO ❌"; tail -20 ~/despertador_salida.log; fi
