# Server Trust Specification

## Purpose

While a client certificate is in use, Node verifies servers (Patchright delegates to `tls.connect`) and does not follow AIA. A server that omits its intermediate certificate then fails with `unable to verify the first certificate`. This capability completes such chains safely, without ever disabling server verification.

## Requirements

### Requirement: Applies only with a client certificate

The system MUST run the server trust completion only when a client certificate is assigned or chosen for the launch (replay from the TUI, replay from the CLI, recording). Without a certificate, the system MUST NOT probe any origin, MUST NOT fetch any URL, MUST NOT touch the Node CA list, and the script, the spawn and the browser launch MUST be identical to those produced before this capability.

#### Scenario: No certificate, no probe
- GIVEN a replay of a recording without a certificate assignment and a probe port that records its calls
- WHEN the replay is prepared
- THEN the probe port and the issuer fetcher are never called and the CA list is unchanged

#### Scenario: Certificate triggers completion
- GIVEN a recording assigned to a valid certificate for `https://a.test`
- WHEN the replay is prepared
- THEN the origin `https://a.test` is probed once before the browser launches

### Requirement: Origin probe

For every assigned origin the system MUST open one TLS connection to the origin host and port with server verification disabled for the probe only, with no client certificate, and MUST read the peer certificate chain (leaf first, with issuer links). The probe MUST read the chain when the connection becomes secure and, when it was not read yet, from the connection error. A server that requires a client certificate MUST still be probed: with TLS 1.3 the chain is readable once secure; with TLS 1.2 the handshake fails but the server leaf is still readable from the error. All origins MUST be probed in parallel. Probe results MUST be used only to decide which intermediates to fetch; a probed certificate MUST NOT be trusted merely because it was seen.

#### Scenario: TLS 1.3 server requiring a certificate
- GIVEN a TLS 1.3 server that requires a client certificate and sends only its leaf
- WHEN the origin is probed
- THEN the chain is read on the secure event and the leaf is returned

#### Scenario: TLS 1.2 server requiring a certificate
- GIVEN a TLS 1.2 server that requires a client certificate, so the handshake errors without a secure event
- WHEN the origin is probed
- THEN the chain is read from the error and the leaf is returned

#### Scenario: Already read chain not overwritten
- GIVEN a connection that becomes secure and then errors
- WHEN the origin is probed
- THEN the chain read on the secure event is used and the error handler does not replace it

#### Scenario: Parallel probing
- GIVEN three assigned origins whose probes each take 1 s
- WHEN completion runs
- THEN all three probes are started before any finishes and the total time is about 1 s, not 3 s

#### Scenario: Unreachable origin
- GIVEN an origin whose connection is refused
- WHEN it is probed
- THEN it yields no certificates and no error is raised

### Requirement: Completion only for an incomplete chain

The system MUST fetch intermediates only when the probed chain does not already end at a trusted certificate: one that is in Node's default or system trust list, or that a certificate in those lists issued (name match and a verified signature). A chain that is already complete MUST yield no extra certificates and MUST trigger no fetch.

#### Scenario: Complete chain
- GIVEN a probed chain whose last certificate is issued by a root in the default trust list
- WHEN completion runs
- THEN no URL is fetched and the extra certificate list for that origin is empty

#### Scenario: Missing intermediate
- GIVEN a probed leaf whose issuer is not trusted and whose AIA names a CA Issuers URL
- WHEN completion runs
- THEN that URL is fetched

#### Scenario: Leaf without AIA
- GIVEN a probed leaf whose issuer is not trusted and that has no AIA extension
- WHEN completion runs
- THEN nothing is fetched and the extra list is empty

### Requirement: AIA CA Issuers fetching and limits

The system MUST read the "CA Issuers" URLs from the AIA extension of the last certificate in the walk and MUST fetch them subject to these limits, with nothing cached across launches:

- At most 3 AIA hops per origin.
- At most the first 5 fetchable CA Issuers URLs of each certificate are tried, in order.
- A 5 s timeout per probe, and a 5 s timeout per fetch (its redirects included), with at most 2 redirects.
- A response body capped at 64 KiB; a larger body MUST be discarded.
- An overall deadline of 10 s shared by all origins; work still running at the deadline MUST be abandoned and its results ignored.
- At most 512 KiB of PEM text in the accepted list; a chain that would exceed it is dropped whole, and earlier origins keep their place.

Only `http:` and `https:` URLs MUST be fetched, with no credentials (a URL carrying userinfo MUST be skipped) and no cookies sent or stored. A redirect target MUST pass the same scheme and userinfo checks, or it is not followed. Only a final `200` response counts. An `https:` URL MUST be fetched with normal server verification. DER and PEM responses MUST be accepted; a PKCS#7 response, or any body that does not parse as one certificate, MUST be skipped.

#### Scenario: DER intermediate
- GIVEN an AIA URL serving the issuer certificate as DER
- WHEN it is fetched
- THEN one certificate is returned

#### Scenario: PEM intermediate
- GIVEN an AIA URL serving the issuer certificate as PEM
- WHEN it is fetched
- THEN one certificate is returned

#### Scenario: PKCS#7 skipped
- GIVEN an AIA URL serving a PKCS#7 bundle
- WHEN it is fetched
- THEN no certificate is returned and no error is raised

#### Scenario: Non-http scheme
- GIVEN AIA URLs `ldap://dir.test/ca`, `file:///etc/passwd` and `ftp://ca.test/i.cer`
- WHEN completion runs
- THEN none is fetched

#### Scenario: Credentials in URL
- GIVEN an AIA URL `http://user:pw@ca.test/i.cer`
- WHEN completion runs
- THEN it is not fetched

#### Scenario: No cookies
- GIVEN an AIA server that sets a cookie
- WHEN the URL is fetched twice in one run
- THEN the second request carries no `Cookie` header

#### Scenario: Redirect limit
- GIVEN an AIA URL that redirects 2 times and then serves a certificate, and another that redirects 3 times
- WHEN each is fetched
- THEN the first returns the certificate and the second returns nothing

#### Scenario: Redirect to another scheme
- GIVEN an AIA URL that redirects to `file:///etc/passwd`
- WHEN fetched
- THEN the redirect is not followed and nothing is returned

#### Scenario: Size cap
- GIVEN an AIA URL serving a 100 KiB body
- WHEN fetched
- THEN the body is discarded, reading stops at the cap and nothing is returned

#### Scenario: Fetch timeout
- GIVEN an AIA server that never answers
- WHEN fetched
- THEN the fetch gives up after 5 s and returns nothing

#### Scenario: Hop limit
- GIVEN a chain missing four intermediates in a row, each certificate naming one CA Issuers URL
- WHEN completion runs
- THEN at most 3 AIA fetches are made for that origin and the chain is not accepted

#### Scenario: URL cap
- GIVEN a leaf whose AIA names seven fetchable CA Issuers URLs, none serving an issuer
- WHEN completion runs
- THEN only the first five are fetched and nothing is kept

#### Scenario: Non-200 response
- GIVEN an AIA URL that answers `404` with a certificate body
- WHEN fetched
- THEN nothing is returned

#### Scenario: Redirect to a credentialed URL
- GIVEN an AIA URL that redirects to `http://user:pw@ca.test/i.cer`
- WHEN fetched
- THEN the redirect is not followed and nothing is returned

#### Scenario: HTTPS issuer URL is verified
- GIVEN an `https:` AIA URL served with a certificate that Node does not trust
- WHEN fetched
- THEN nothing is returned

#### Scenario: PEM budget
- GIVEN two origins whose accepted chains together exceed 512 KiB of PEM text
- WHEN completion runs
- THEN the first origin's chain is kept and the chain that would exceed the budget is dropped whole

#### Scenario: Overall deadline
- GIVEN three origins whose fetches would together take 25 s
- WHEN completion runs
- THEN completion returns after at most 10 s with whatever was already accepted

#### Scenario: No caching across launches
- GIVEN two consecutive launches for the same origin
- WHEN completion runs for each
- THEN each launch probes and fetches again

### Requirement: Accepting a fetched intermediate

A fetched certificate MUST be kept only if all of these hold: it is a CA certificate (basic constraints `CA:TRUE`); it is within its validity period at probe time; it issues the previous certificate in the walk (`checkIssued` and a signature `verify` with its public key both succeed); and the walk ends at a trusted certificate as defined for an incomplete chain. A fetched certificate that fails any condition is discarded and the next CA Issuers URL of the same certificate is tried. When no URL of a certificate yields an acceptable issuer, when a certificate repeats in the walk, or when the walk does not end trusted, the system MUST keep none of the certificates of that walk. Duplicates MUST be removed.

#### Scenario: Valid walk accepted
- GIVEN a leaf, a fetched CA intermediate that is valid and signed the leaf, and a trusted root that issued the intermediate
- WHEN the walk is evaluated
- THEN the intermediate is accepted

#### Scenario: Not a CA
- GIVEN a fetched certificate with `CA:FALSE` that otherwise matches the issuer name, from the only CA Issuers URL
- WHEN the walk is evaluated
- THEN it is rejected and the walk yields nothing

#### Scenario: Next URL after a rejected response
- GIVEN a leaf whose first CA Issuers URL serves a `CA:FALSE` certificate and whose second serves a valid issuing intermediate under a trusted root
- WHEN the walk is evaluated
- THEN the first response is discarded and the intermediate from the second URL is kept

#### Scenario: Issuer loop
- GIVEN a fetched intermediate whose AIA points back to a certificate already in the walk
- WHEN the walk is evaluated
- THEN the walk stops and none of its certificates are kept

#### Scenario: Expired intermediate
- GIVEN a fetched CA certificate whose `notAfter` is in the past
- WHEN the walk is evaluated
- THEN it is rejected

#### Scenario: Not yet valid intermediate
- GIVEN a fetched CA certificate whose `notBefore` is in the future
- WHEN the walk is evaluated
- THEN it is rejected

#### Scenario: Name matches but signature does not
- GIVEN a fetched CA certificate with the leaf's issuer name but a different key
- WHEN the walk is evaluated
- THEN it is rejected because the signature does not verify

#### Scenario: Does not issue the previous certificate
- GIVEN a fetched valid CA certificate unrelated to the leaf
- WHEN the walk is evaluated
- THEN it is rejected

#### Scenario: Walk ends at an untrusted issuer
- GIVEN a walk whose last accepted certificate is issued by a root that is in neither the default nor the system list
- WHEN the walk is evaluated
- THEN none of its certificates are kept

#### Scenario: Two-intermediate chain
- GIVEN a leaf, intermediate B issuing the leaf, intermediate A issuing B, and a trusted root issuing A
- WHEN the walk is evaluated
- THEN both A and B are kept

#### Scenario: Shared intermediate
- GIVEN two origins that need the same intermediate
- WHEN completion runs
- THEN the extra list contains that certificate once

#### Scenario: Self-signed untrusted leaf
- GIVEN a probed self-signed leaf that is not trusted
- WHEN completion runs
- THEN nothing is kept and Node's CA list is unchanged, so the browser's own verification still decides (it is not testable without a browser)

### Requirement: Failures are silent and never fatal

A failure of any kind during probing, fetching, parsing or evaluating (refused connection, timeout, malformed bytes, thrown error) MUST NOT abort the launch, MUST NOT change the exit code and MUST print nothing to stdout, stderr or logs. The origin then contributes no certificates and the browser reports its own TLS error if the chain stays incomplete.

#### Scenario: Probe throws
- GIVEN a probe port that throws for one of two origins
- WHEN completion runs
- THEN the other origin's certificates are still returned and no error is raised

#### Scenario: Malformed AIA body
- GIVEN an AIA URL serving random bytes
- WHEN completion runs
- THEN the origin contributes nothing and nothing is printed

#### Scenario: Launch proceeds
- GIVEN every probe and fetch failing
- WHEN a certificate replay is prepared
- THEN the script child is still spawned with an empty `extraCaCertificates`

### Requirement: Server verification is never disabled

Disabling verification MUST be confined to the probe connection, which sends no client certificate and no application data. The system MUST NOT disable verification for the browser, the replay script or the recording, MUST NOT set `NODE_TLS_REJECT_UNAUTHORIZED`, and MUST NOT add any certificate to the trust list that fails the acceptance rules.

#### Scenario: Probe is the only unverified connection
- GIVEN the source of the server-trust feature and of the generated prelude
- WHEN scanned for `rejectUnauthorized: false` and `NODE_TLS_REJECT_UNAUTHORIZED`
- THEN `rejectUnauthorized: false` appears only in the probe adapter and `NODE_TLS_REJECT_UNAUTHORIZED` appears nowhere

#### Scenario: Probe sends no certificate
- GIVEN a server that records the client certificate it received
- WHEN the origin is probed
- THEN the server received none

### Requirement: The Node CA list while a certificate is in use

While a certificate is in use, Node's default CA list MUST be the de-duplicated union of the default store, the system store and the accepted intermediates. The default and system stores MUST be included even when the accepted list is empty, so that roots that exist only in the OS store are trusted. The list MUST be applied before the browser launches. After a recording that used a certificate ends (saved, discarded, closed by the user or failed to launch), the process that applied the list in-process (the TUI) MUST restore the previous default CA list, so a later recording without a certificate sees an unchanged Node trust store. Without an assigned certificate the CA list MUST NOT be changed.

#### Scenario: Union with empty extras
- GIVEN no accepted intermediates and a system store holding a root that the default store lacks
- WHEN the list is built
- THEN it contains the default roots and that system root, each once

#### Scenario: Union with extras
- GIVEN one accepted intermediate
- WHEN the list is built
- THEN it contains the default roots, the system roots and the intermediate, each once

#### Scenario: Restored after recording
- GIVEN a TUI recording with a certificate that applied the extended list
- WHEN the recording ends, whether it saved, failed or was cancelled
- THEN the previous default CA list is restored

#### Scenario: Later recording without certificate
- GIVEN a certificate recording that has ended and a following recording without a certificate
- WHEN the second recording starts
- THEN Node's default CA list holds the same certificates as before the first recording

#### Scenario: Restore on launch failure
- GIVEN a certificate recording whose browser launch throws after the list was applied
- WHEN the failure is handled
- THEN the previous default CA list is restored

### Requirement: No secrets in the process

Server trust completion MUST handle only public certificates. It MUST NOT receive, read or log the client certificate bytes, key or password.

#### Scenario: Ports carry no secrets
- GIVEN the server trust use case and its ports
- WHEN their inputs are inspected
- THEN they accept only origins and public certificate data
