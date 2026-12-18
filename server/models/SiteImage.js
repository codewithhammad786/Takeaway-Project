const mongoose = require('mongoose');

// Photos the manager uploads for the website itself (currently the two home-page hero photos). They
// are kept in the database rather than on the server's disk because hosting platforms like Railway
// wipe the disk on every deploy, which would silently bring the old stock photos back.
const siteImageSchema = new mongoose.Schema(
  {
    slot: { type: String, required: true, unique: true, enum: ['heroMain', 'heroAccent'] },
    data: { type: Buffer, required: true },
    contentType: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SiteImage', siteImageSchema);
