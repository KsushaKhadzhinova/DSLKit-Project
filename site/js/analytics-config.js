// The only place with the analytics identifiers. Both stay empty until the owner pastes them:
// ga4Id is a GA4 measurement id (G-XXXXXXXXXX), gtmId is a Tag Manager container id (GTM-XXXXXXX).
// While gtmId is empty, no analytics script is ever added to the page, whatever the visitor chose.
export const ANALYTICS_CONFIG = Object.freeze({ ga4Id: '', gtmId: '' });
