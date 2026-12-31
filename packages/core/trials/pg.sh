# start|stop|crash a PostgreSQL 18 on disk, with fsync, as a server would have it
H=/tmp/sawhorse-pg18; D=/var/tmp/proof-pg; export LD_LIBRARY_PATH=$H/lib
as() { setpriv --reuid=65534 --regid=65534 --clear-groups "$@"; }
case $1 in
 new) rm -rf $D; mkdir -p $D; chown 65534:65534 $D; cd /; as $H/bin/initdb -D $D -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null; $0 start;;
 start) cd /; as $H/bin/pg_ctl -D $D -w -l $D/log -o "-k $D -c listen_addresses= -c dynamic_shared_memory_type=mmap -c max_connections=200 -c shared_buffers=1GB -c max_wal_size=4GB -c synchronous_commit=${SYNC:-on}" start >/dev/null;;
 stop) cd /; as $H/bin/pg_ctl -D $D -m immediate stop >/dev/null;;
esac
