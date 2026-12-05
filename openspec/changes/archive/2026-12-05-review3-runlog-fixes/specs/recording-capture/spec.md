# Delta for recording-capture

## MODIFIED Requirements

### Requirement: Waited URLs carry no path parameters

A recorded `wait-for-url` URL MUST keep, in each path segment, only the text before its first `;`. Everything from that `;` on is dropped, whether or not it has the form `;name=value` (`;jsessionid=...` and the like), because such parameters differ on every session. Trade-off: two addresses that differ only in path parameters count as the same address. Query, fragment, origin and a `goto` URL are untouched.
(Previously: the text named `;name=value` parameters only, while the rule drops anything after `;`.)

#### Scenario: Session id in the path
- GIVEN the page requests `https://idp.test/sso/login;jsessionid=AB12`
- WHEN the navigation is classified
- THEN the stored `wait-for-url` is `https://idp.test/sso/login`

#### Scenario: Semicolon that is not a parameter
- GIVEN the page requests `https://files.test/files/a;b.txt`
- WHEN the navigation is classified
- THEN the stored `wait-for-url` is `https://files.test/files/a`
