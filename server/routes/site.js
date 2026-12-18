const express = require('express');
const SiteImage = require('../models/SiteImage');

// Public, read-only: lets the home page show the photos the manager uploaded. Mounted before the
// global /api rate limiter in server.js since every home-page visit asks for these.
const router = express.Router();

// GET /api/site/images — which slots have an uploaded photo, with a version to bust browser caches.
router.get('/images', async (req, res, next) => {
  try {
    const rows = await SiteImage.find({}).select('slot updatedAt');
    const result = { heroMain: null, heroAccent: null };
    for (const row of rows) result[row.slot] = new Date(row.updatedAt).getTime();
    res.set('Cache-Control', 'no-cache');
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// GET /api/site/image/:slot — the photo itself. The page asks for it with ?v=<version>, so it can be
// cached for a long time and still update the moment a new one is uploaded.
router.get('/image/:slot', async (req, res, next) => {
  try {
    const image = await SiteImage.findOne({ slot: req.params.slot });
    if (!image) return res.status(404).end();
    res.set('Content-Type', image.contentType);
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(image.data);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
