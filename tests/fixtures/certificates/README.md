# Certificate fixtures

Throwaway PKI for the certificate-vault tests. Nothing here protects anything:
the keys were generated for these tests only, the CA key was deleted, and no
plaintext PEM private key is committed.

| File                | Content                                                                                   | Password      |
| ------------------- | ----------------------------------------------------------------------------------------- | ------------- |
| `ca.pem`            | Test CA certificate (CN=Browser Recorder Test CA)                                         | none          |
| `server.p12`        | `CN=localhost`, SAN `localhost` and `127.0.0.1`, server auth                              | `test-server` |
| `client-modern.p12` | `CN=BROWSER RECORDER TEST - 00000000T`, OpenSSL 3 defaults (AES-256, PBKDF2, SHA-256 MAC) | `test-modern` |
| `client-legacy.p12` | Same subject, `-legacy` (RC2-40, 3DES, SHA-1 MAC); needs `node --openssl-legacy-provider` | `test-legacy` |

All certificates are valid for 36500 days (until 2126).

## Regenerating

Use OpenSSL 3.x (Homebrew: `/opt/homebrew/bin/openssl`) in an empty scratch
folder, then copy only the four files above and delete the rest (the CA key,
CSRs, serial file and PEM keys).

```sh
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.pem -days 36500 \
  -subj "/CN=Browser Recorder Test CA"

printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n' > server.ext
printf 'basicConstraints=CA:FALSE\nextendedKeyUsage=clientAuth\n' > client.ext

openssl req -newkey rsa:2048 -nodes -keyout server.key -out server.csr -subj "/CN=localhost"
openssl x509 -req -in server.csr -CA ca.pem -CAkey ca.key -CAcreateserial -out server.pem \
  -days 36500 -extfile server.ext
openssl pkcs12 -export -inkey server.key -in server.pem -certfile ca.pem \
  -out server.p12 -passout pass:test-server

for kind in modern legacy; do
  openssl req -newkey rsa:2048 -nodes -keyout client-$kind.key -out client-$kind.csr \
    -subj "/CN=BROWSER RECORDER TEST - 00000000T"
  openssl x509 -req -in client-$kind.csr -CA ca.pem -CAkey ca.key -CAcreateserial \
    -out client-$kind.pem -days 36500 -extfile client.ext
done

openssl pkcs12 -export -inkey client-modern.key -in client-modern.pem -certfile ca.pem \
  -out client-modern.p12 -passout pass:test-modern
openssl pkcs12 -export -legacy -inkey client-legacy.key -in client-legacy.pem -certfile ca.pem \
  -out client-legacy.p12 -passout pass:test-legacy
```
