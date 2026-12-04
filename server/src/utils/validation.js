const z = require('zod');

const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().email('Invalid email'),
  phone: z.string().min(10, 'Phone must be at least 10 characters').max(20),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['player', 'host', 'admin']),
  ffUid: z.string().optional(),
  ffName: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email'),
  password: z.string().min(1, 'Password is required'),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

const updateMeSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  phone: z.string().min(10).max(20).optional(),
  ffName: z.string().optional(),
  avatarUrl: z.string().url('Invalid avatar URL').optional(),
});

module.exports = {
  registerSchema,
  loginSchema,
  refreshSchema,
  updateMeSchema,
};
