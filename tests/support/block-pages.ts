/** Fixture block pages: what each vendor serves, with a known ID inside. */
export const F5_SUPPORT_ID = '1234567890123456789';
export const CLOUDFLARE_RAY_ID = '8a1b2c3d4e5f6a7b';
export const AKAMAI_REFERENCE = '18.2f0a1b02.1710000000.1a2b3c4d';
export const IMPERVA_INCIDENT = '123000000000000-4567890123456789';

export const F5_PAGE = `<html><head><title>Request Rejected</title></head><body>The requested URL was rejected. Please consult with your administrator.<br><br>Your support ID is: ${F5_SUPPORT_ID}<br><br><a href="javascript:history.back();">[Go Back]</a></body></html>`;

export const CLOUDFLARE_PAGE = `<!DOCTYPE html><html><head><title>Attention Required! | Cloudflare</title></head><body><h1>Sorry, you have been blocked</h1><div>Cloudflare Ray ID: <strong class="font-semibold">${CLOUDFLARE_RAY_ID}</strong></div></body></html>`;

/** Akamai writes the space and the number sign as numeric entities. */
export const AKAMAI_PAGE = `<HTML><HEAD><TITLE>Access Denied</TITLE></HEAD><BODY><H1>Access Denied</H1>You don't have permission to access this server.<P>Reference&#32;&#35;${AKAMAI_REFERENCE.replaceAll('.', '&#46;')}</BODY></HTML>`;

export const IMPERVA_PAGE = `<html><body>Request unsuccessful. Incapsula incident ID: ${IMPERVA_INCIDENT}</body></html>`;

/** A 522 origin error carries a Ray ID too, but it is not a block. */
export const CLOUDFLARE_522_PAGE = `<html><body><h1>Connection timed out</h1>Error code 522<div>Cloudflare Ray ID: <strong>${CLOUDFLARE_RAY_ID}</strong></div></body></html>`;

export const MENTIONS_REJECTED_PAGE =
  '<html><body><p>Your application was rejected by the committee.</p><p>Contact the support ID desk.</p></body></html>';

/** A Cloudflare block that carries no readable Ray ID. */
export const CLOUDFLARE_NO_ID_PAGE =
  '<html><body><h1>Sorry, you have been blocked</h1><p>Ray ID: pending</p></body></html>';

export const HOSTILE_ID_PAGE = `<html><body>The requested URL was rejected. Your support ID is: ${'9'.repeat(70)}</body></html>`;
