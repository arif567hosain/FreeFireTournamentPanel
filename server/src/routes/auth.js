const express = require('express');
const router = express.Router();
const {
  register,
  login,
  refresh,
  getMe,
  updateMe,
} = require('../controllers/authController');
const { auth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  registerSchema,
  loginSchema,
  refreshSchema,
  updateMeSchema,
} = require('../utils/validation');

router.post('/register', validate(registerSchema), register);
router.post('/login', validate(loginSchema), login);
router.post('/refresh', validate(refreshSchema), refresh);
router.get('/me', auth, getMe);
router.put('/me', auth, validate(updateMeSchema), updateMe);

module.exports = router;
