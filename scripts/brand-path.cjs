const fs = require('node:fs');
const path = require('node:path');

// Keep an existing installation's records together. Fresh installs use Vezquill.
module.exports = function brandPath(root, name) {
  const current = path.join(root, name);
  const previous = path.join(root, name.replace('vezquill', 'lemmata'));
  return !fs.existsSync(current) && fs.existsSync(previous) ? previous : current;
};
