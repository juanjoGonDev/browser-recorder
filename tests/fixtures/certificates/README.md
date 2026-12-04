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

## AIA chain set (server chain completion)

A second throwaway PKI, used to test completing a server chain whose
intermediate the server does not send. The root and intermediate keys were
deleted after signing; only the files below are committed.

| File                   | Content                                                                                          | Password          |
| ---------------------- | ------------------------------------------------------------------------------------------------ | ----------------- |
| `aia-root.pem`         | Self-signed root `CN=Browser Recorder AIA Test Root`                                             | none              |
| `aia-intermediate.cer` | DER, `CN=Browser Recorder AIA Test Intermediate`, `CA:TRUE`, signed by the root                  | none              |
| `aia-impostor.cer`     | DER, the same subject as the intermediate but a different key (name matches, signature does not) | none              |
| `aia-leaf.cer`         | DER, `CN=localhost`, SAN `localhost` and `127.0.0.1`, signed by the intermediate                 | none              |
| `aia-server.p12`       | The leaf and its key, leaf only (no intermediate, no root): the server omits the chain           | `test-aia-server` |

The leaf's AIA extension names `http://127.0.0.1:29391/intermediate.cer`. Port
`29391` is below every operating system's ephemeral range, so no port-0 server in
a parallel test worker can take it. Exactly one test file binds it
(`tests/e2e/server-trust/aia-chain-completion.test.ts`, through
`tests/support/aia-server.ts`); the adapter tests use their own port-0 servers.
All certificates are valid for 36500 days.

### Regenerating

Use OpenSSL 3.x in an empty scratch folder, then copy only the five files above.
To use another port, change it in `leaf.ext` below and in `AIA_PORT` of
`tests/support/aia-server.ts`.

```sh
openssl req -x509 -newkey rsa:2048 -nodes -keyout root.key -out aia-root.pem -days 36500 \
  -subj "/CN=Browser Recorder AIA Test Root" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign"

printf 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n' > ca.ext

# The intermediate and the impostor share a subject and differ only in their key.
for name in intermediate impostor; do
  openssl req -newkey rsa:2048 -nodes -keyout $name.key -out $name.csr \
    -subj "/CN=Browser Recorder AIA Test Intermediate"
  openssl x509 -req -in $name.csr -CA aia-root.pem -CAkey root.key -CAcreateserial \
    -out $name.pem -days 36500 -extfile ca.ext
  openssl x509 -in $name.pem -outform DER -out aia-$name.cer
done

printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth,clientAuth\nauthorityInfoAccess=caIssuers;URI:http://127.0.0.1:29391/intermediate.cer\n' > leaf.ext
openssl req -newkey rsa:2048 -nodes -keyout leaf.key -out leaf.csr -subj "/CN=localhost"
openssl x509 -req -in leaf.csr -CA intermediate.pem -CAkey intermediate.key -CAcreateserial \
  -out leaf.pem -days 36500 -extfile leaf.ext
openssl x509 -in leaf.pem -outform DER -out aia-leaf.cer

# Leaf only: no -certfile, so the server never sends its intermediate.
openssl pkcs12 -export -inkey leaf.key -in leaf.pem -out aia-server.p12 -passout pass:test-aia-server
```
