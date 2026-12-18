const express = require('express');
const multer = require('multer');
const Order = require('../models/Order');
const SiteImage = require('../models/SiteImage');
const requireAdmin = require('../middleware/requireAdmin');
const { PERIODS, ReportRangeError, resolveRange, previousRange, buildReport, ordersToCsv } = require('../utils/salesReport');

// Manager-only extras, mounted under /api/admin next to routes/admin.js: sales reports (with CSV
// download) and the home-page photo uploads.
const router = express.Router();

const REPORT_FIELDS = 'createdAt orderNumber branch orderType subtotal discount deliveryFee total items.name items.price items.quantity';

function paidOrdersBetween(start, end) {
  const filter = { paymentStatus: 'Paid' };
  if (start || end) {
    filter.createdAt = {};
    if (start) filter.createdAt.$gte = start;
    if (end) filter.createdAt.$lt = end;
  }
  return Order.find(filter).select(REPORT_FIELDS).sort({ createdAt: 1 }).lean();
}

function rangeFromQuery(query) {
  const period = PERIODS.includes(query.period) ? query.period : 'this_month';
  return resolveRange(period, new Date(), { from: query.from, to: query.to });
}

// GET /api/admin/sales?period=last_3_months   (or period=custom&from=2026-01-01&to=2026-03-31)
router.get('/sales', requireAdmin, async (req, res, next) => {
  try {
    const range = rangeFromQuery(req.query);
    const prev = previousRange(range);
    const [orders, previousOrders] = await Promise.all([
      paidOrdersBetween(range.start, range.end),
      prev ? paidOrdersBetween(prev.start, prev.end) : Promise.resolve(null),
    ]);
    res.json(buildReport(orders, range, previousOrders));
  } catch (err) {
    if (err instanceof ReportRangeError) return res.status(400).json({ message: err.message });
    next(err);
  }
});

// GET /api/admin/sales/export?period=... — one row per paid order, no customer details.
router.get('/sales/export', requireAdmin, async (req, res, next) => {
  try {
    const range = rangeFromQuery(req.query);
    const orders = await paidOrdersBetween(range.start, range.end);
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="bunndough-sales-${range.period}.csv"`);
    res.send('\uFEFF' + ordersToCsv(orders));
  } catch (err) {
    if (err instanceof ReportRangeError) return res.status(400).json({ message: err.message });
    next(err);
  }
});

// ---- home-page photos ----
const SLOTS = ['heroMain', 'heroAccent'];
const IMAGE_SIGNATURES = [
  { type: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'image/png', test: (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { type: 'image/webp', test: (b) => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' },
];

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
});

// POST /api/admin/site-images/:slot — replaces that photo. The type is decided from the file's own
// bytes, not from what the browser claims, so a mislabelled file can't be stored as an "image".
router.post('/site-images/:slot', requireAdmin, (req, res, next) => {
  if (!SLOTS.includes(req.params.slot)) return res.status(404).json({ message: 'Unknown photo slot' });

  photoUpload.single('image')(req, res, async (err) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'That photo is too large (4 MB maximum).' : err.message || 'Upload failed';
      return res.status(400).json({ message });
    }
    try {
      if (!req.file) return res.status(400).json({ message: 'No photo was uploaded' });
      const match = IMAGE_SIGNATURES.find((s) => s.test(req.file.buffer));
      if (!match) return res.status(400).json({ message: 'Only JPG, PNG or WEBP photos are allowed.' });

      const image = await SiteImage.findOneAndUpdate(
        { slot: req.params.slot },
        { slot: req.params.slot, data: req.file.buffer, contentType: match.type },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      res.json({ slot: image.slot, version: new Date(image.updatedAt).getTime() });
    } catch (e) {
      next(e);
    }
  });
});

// DELETE /api/admin/site-images/:slot — goes back to the built-in photo.
router.delete('/site-images/:slot', requireAdmin, async (req, res, next) => {
  try {
    if (!SLOTS.includes(req.params.slot)) return res.status(404).json({ message: 'Unknown photo slot' });
    await SiteImage.deleteOne({ slot: req.params.slot });
    res.json({ message: 'Photo reset' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
