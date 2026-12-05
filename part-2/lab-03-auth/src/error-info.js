// Plain-language description of every status the application answers with. Used by the JSON errors and the HTML pages.
// Nothing here depends on the request, so no path, SQL text or secret can leak through it.
const INFO = {
  400: ['bad_request', 'Bad request', 'The server could not accept the data of the request.', 'Check the fields listed in the answer and send the request again.'],
  401: ['unauthorized', 'Authentication required', 'The server does not know who is asking: the token or the password is missing, wrong or expired.', 'Log in again and repeat the request with the new token.'],
  403: ['forbidden', 'Access denied', 'You are known to the server, but your role does not allow this action.', 'Ask an administrator for the needed role.'],
  404: ['not_found', 'Not found', 'There is nothing at this address.', 'Check the address or check the server status.'],
  405: ['method_not_allowed', 'Method not allowed', 'This address exists but does not accept this kind of request.', 'Use one of the methods named in the Allow header.'],
  409: ['conflict', 'Conflict', 'The request contradicts the current state of the data.', 'Reload the data and try again.'],
  413: ['payload_too_large', 'Request too large', 'The body of the request is larger than the server accepts.', 'Send less data.'],
  415: ['unsupported_media_type', 'Unsupported media type', 'The server accepts only JSON bodies in UTF-8.', 'Send the body with Content-Type: application/json.'],
  429: ['too_many_requests', 'Too many requests', 'There were too many requests or failed attempts in a short time.', 'Wait for the time in the Retry-After header and try again.'],
  500: ['internal_error', 'Internal server error', 'The server failed and the action was not performed. A usual cause is a failed write to the database, the request journal included.', 'Try again later and give the request number to the administrator.'],
  503: ['database_unavailable', 'Service unavailable', 'The database cannot be reached, so the action was not performed.', 'Try again in a few minutes.'],
};

// A status without its own entry is described by the general one of its class.
const describe = (status) => {
  const [code, title, message, advice] = INFO[status] ?? INFO[status >= 500 ? 500 : 400];
  return { code, title, message, advice };
};

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const errorPage = (status, reason, requestId) => {
  const { title, message, advice } = describe(status);
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${status} ${title} | DSLKit</title>
<style>body{font-family:system-ui,sans-serif;background:#f4f6fb;color:#1f2937;margin:0}main{max-width:36rem;margin:10vh auto;padding:2rem;background:#fff;border-top:4px solid #4f46e5;border-radius:8px}a{color:#4f46e5}</style></head>
<body>
<main>
<p>DSLKit</p>
<h1>${status} ${title}</h1>
<p>${message}</p>
<p><strong>In this case:</strong> ${escapeHtml(reason)}</p>
<p><strong>What to do:</strong> ${advice}</p>
<p>Request number: <code>${escapeHtml(requestId)}</code></p>
<p><a href="/health">Server status</a></p>
</main>
</body>
</html>
`;
};

module.exports = { describe, errorPage, escapeHtml };
