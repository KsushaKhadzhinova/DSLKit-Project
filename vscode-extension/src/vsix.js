'use strict';
const { zip } = require('./zip.js');
const { escape } = require('./logic.js');

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".js" ContentType="application/javascript"/><Default Extension=".md" ContentType="text/markdown"/><Default Extension=".vsixmanifest" ContentType="text/xml"/></Types>';

const manifest = (pkg) =>
  `<?xml version="1.0" encoding="utf-8"?><PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011"><Metadata><Identity Language="en-US" Id="${escape(pkg.name)}" Version="${escape(pkg.version)}" Publisher="${escape(pkg.publisher)}"/><DisplayName>${escape(pkg.displayName)}</DisplayName><Description xml:space="preserve">${escape(pkg.description)}</Description><Categories>${escape(pkg.categories.join(','))}</Categories></Metadata><Installation><InstallationTarget Id="Microsoft.VisualStudio.Code" Version="${escape(pkg.engines.vscode)}"/></Installation><Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets></PackageManifest>`;

// The .vsix bytes: the vsix files plus every file of the extension under `extension/`.
const vsix = (pkg, files) =>
  zip([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: 'extension.vsixmanifest', data: manifest(pkg) },
    ...files.map(({ name, data }) => ({ name: `extension/${name}`, data })),
  ]);

module.exports = { vsix, manifest };
