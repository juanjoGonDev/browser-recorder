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

## Forged-identifier set (signature check) and self-signed server

The AIA root key was deleted, so a certificate signed by that root cannot be
made again. A second throwaway PKI therefore holds the impostor that only a
signature check can reject: it has the intermediate's subject **and** subject
key identifier (SKID), a different key, and is signed by the trusted root, so
the name and key-identifier checks pass and only `verify` fails. All keys were
deleted after signing; validity is 36500 days.

| File                          | Content                                                                                | Password          |
| ----------------------------- | -------------------------------------------------------------------------------------- | ----------------- |
| `aia-forged-root.pem`         | Self-signed root `CN=Browser Recorder Forged Test Root`                                | none              |
| `aia-forged-intermediate.cer` | DER, `CN=Browser Recorder Forged Test Intermediate`, `CA:TRUE`, signed by the root     | none              |
| `aia-forged-impostor.cer`     | DER, same subject and same SKID as the intermediate, another key, signed by the root   | none              |
| `aia-forged-leaf.cer`         | DER, `CN=localhost`, signed by the intermediate (AIA names port `29392`, never served) | none              |
| `selfsigned-server.p12`       | A self-signed `CN=localhost` leaf (SAN `localhost`, `127.0.0.1`) and its key           | `test-selfsigned` |

```sh
openssl req -x509 -newkey rsa:2048 -nodes -keyout root.key -out aia-forged-root.pem -days 36500 \
  -subj "/CN=Browser Recorder Forged Test Root" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign"

printf 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n' > intermediate.ext
openssl req -newkey rsa:2048 -nodes -keyout intermediate.key -out intermediate.csr \
  -subj "/CN=Browser Recorder Forged Test Intermediate"
openssl x509 -req -in intermediate.csr -CA aia-forged-root.pem -CAkey root.key -CAcreateserial \
  -out intermediate.pem -days 36500 -extfile intermediate.ext

# The impostor reuses the intermediate's SKID, copied from the line below.
SKID=$(openssl x509 -in intermediate.pem -noout -ext subjectKeyIdentifier | sed -n 2p | tr -d ' ')
printf "basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=$SKID\nauthorityKeyIdentifier=keyid\n" > impostor.ext
openssl req -newkey rsa:2048 -nodes -keyout impostor.key -out impostor.csr \
  -subj "/CN=Browser Recorder Forged Test Intermediate"
openssl x509 -req -in impostor.csr -CA aia-forged-root.pem -CAkey root.key -CAcreateserial \
  -out impostor.pem -days 36500 -extfile impostor.ext

printf 'basicConstraints=CA:FALSE\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\nsubjectAltName=DNS:localhost,IP:127.0.0.1\nauthorityInfoAccess=caIssuers;URI:http://127.0.0.1:29392/intermediate.cer\n' > leaf.ext
openssl req -newkey rsa:2048 -nodes -keyout leaf.key -out leaf.csr -subj "/CN=localhost"
openssl x509 -req -in leaf.csr -CA intermediate.pem -CAkey intermediate.key -CAcreateserial \
  -out leaf.pem -days 36500 -extfile leaf.ext

for n in intermediate impostor leaf; do openssl x509 -in $n.pem -outform DER -out aia-forged-$n.cer; done

openssl req -x509 -newkey rsa:2048 -nodes -keyout selfsigned.key -out selfsigned.pem -days 36500 \
  -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
  -addext "basicConstraints=critical,CA:FALSE"
openssl pkcs12 -export -inkey selfsigned.key -in selfsigned.pem -out selfsigned-server.p12 \
  -passout pass:test-selfsigned
```
