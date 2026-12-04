const jwt = require('jsonwebtoken');
const User = require('../models/User');

const generateTokens = (userId) => {
  const accessToken = jwt.sign(
    { userId },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRY || '15m' }
  );
  const refreshToken = jwt.sign(
    { userId },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRY || '7d' }
  );
  return { accessToken, refreshToken };
};

exports.register = async (req, res) => {
  const { name, email, phone, password, role, ffUid, ffName } = req.body;

  let user = await User.findOne({ email });
  if (user) {
    return res.status(409).json({
      success: false,
      error: { code: 'EMAIL_EXISTS', message: 'Email already registered' },
    });
  }

  if (role === 'player') {
    if (!ffUid) {
      return res.status(400).json({
        success: false,
        error: { code: 'FFUID_REQUIRED', message: 'ffUid is required for players' },
      });
    }
    const existingFfUid = await User.findOne({ ffUid });
    if (existingFfUid) {
      return res.status(409).json({
        success: false,
        error: { code: 'FFUID_EXISTS', message: 'FF UID already registered' },
      });
    }
  }

  user = new User({
    name,
    email,
    phone,
    passwordHash: password,
    role,
    ffUid: role === 'player' ? ffUid : undefined,
    ffName: role === 'player' ? ffName : undefined,
  });
  await user.save();

  const { accessToken, refreshToken } = generateTokens(user._id);

  return res.status(201).json({
    success: true,
    data: { accessToken, refreshToken, user: user.toJSON() },
  });
};

exports.login = async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
    });
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    return res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
    });
  }

  const { accessToken, refreshToken } = generateTokens(user._id);

  return res.json({
    success: true,
    data: { accessToken, refreshToken, user: user.toJSON() },
  });
};

exports.refresh = async (req, res) => {
  const { refreshToken } = req.body;

  try {
    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const accessToken = jwt.sign(
      { userId: decoded.userId },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: process.env.JWT_ACCESS_EXPIRY || '15m' }
    );
    return res.json({ success: true, data: { accessToken } });
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: { code: 'INVALID_REFRESH_TOKEN', message: 'Invalid or expired refresh token' },
    });
  }
};

exports.getMe = async (req, res) => {
  return res.json({ success: true, data: { user: req.user.toJSON() } });
};

exports.updateMe = async (req, res) => {
  const allowedUpdates = ['name', 'phone', 'ffName', 'avatarUrl'];
  const updates = {};
  for (const key of allowedUpdates) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }

  const user = await User.findByIdAndUpdate(req.user._id, updates, {
    new: true,
  }).select('-passwordHash');

  return res.json({ success: true, data: { user } });
};
