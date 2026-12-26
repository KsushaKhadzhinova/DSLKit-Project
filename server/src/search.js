'use strict';
const { Sequelize } = require('sequelize');

// Search text is normalised in code (NFC + lower case), so the match does not depend on the collation of the database.
const normalize = (s) => s.normalize('NFC').toLowerCase();

// LIKE gets an explicit escape character; "!" avoids backslash quoting differences.
const escapeLike = (s) => s.replace(/[!%_]/g, (c) => `!${c}`);

// "Contains" over the precomputed searchText column; `sequelize.escape` quotes the value for the dialect.
function containsText(sequelize, column, q) {
  const pattern = sequelize.escape(`%${escapeLike(normalize(q))}%`);
  return Sequelize.literal(`${column} LIKE ${pattern} ESCAPE '!'`);
}

module.exports = { containsText, escapeLike, normalize };
