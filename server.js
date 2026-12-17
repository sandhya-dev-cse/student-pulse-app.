require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const { User, Attendance, DailyTask } = require('./models');
const {
  resolveDateString,
  applyAttendanceAction,
  computePresentStreak,
} = require('./logic');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-studentpulse-secret-change-me';

if (!process.env.JWT_SECRET) {
  console.warn('Warning: JWT_SECRET not set in .env; using development fallback secret.');
}

function signToken(user) {
  return jwt.sign(
    { id: user._id.toString(), role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function serializeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    rollNo: user.rollNo || '',
    department: user.department || '',
  };
}

function requireAuth(expectedRole) {
  return async (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) return res.status(401).json({ error: 'Authentication required.' });

    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (expectedRole && payload.role !== expectedRole) {
        return res.status(403).json({ error: `Requires ${expectedRole} access.` });
      }
      req.auth = payload;
      next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    }
  };
}

async function seedIfEmpty() {
  const count = await User.countDocuments();
  if (count > 0) return;

  const adminHash = await bcrypt.hash('admin123', 10);
  const studentHash = await bcrypt.hash('student123', 10);

  await User.create({
    name: 'Dr. Kavya Nair',
    email: 'admin@studentpulse.edu',
    passwordHash: adminHash,
    role: 'admin',
    rollNo: 'ADM-01',
    department: 'Administration',
  });

  const students = await User.insertMany([
    {
      name: 'Aarav Sharma',
      email: 'aarav@studentpulse.edu',
      passwordHash: studentHash,
      role: 'student',
      rollNo: 'CS-2401',
      department: 'Computer Science',
    },
    {
      name: 'Diya Patel',
      email: 'diya@studentpulse.edu',
      passwordHash: studentHash,
      role: 'student',
      rollNo: 'CS-2402',
      department: 'Computer Science',
    },
    {
      name: 'Rohan Verma',
      email: 'rohan@studentpulse.edu',
      passwordHash: studentHash,
      role: 'student',
      rollNo: 'AI-2403',
      department: 'AI & Data Science',
    },
    {
      name: 'Meera Iyer',
      email: 'meera@studentpulse.edu',
      passwordHash: studentHash,
      role: 'student',
      rollNo: 'EC-2404',
      department: 'Electronics',
    },
  ]);

  const today = resolveDateString();
  const checkInMorning = new Date();
  checkInMorning.setHours(9, 10, 0, 0);
  const checkOutAfternoon = new Date();
  checkOutAfternoon.setHours(16, 45, 0, 0);

  await Attendance.insertMany([
    {
      studentId: students[0]._id,
      date: today,
      status: 'present',
      checkInAt: checkInMorning,
    },
    {
      studentId: students[1]._id,
      date: today,
      status: 'present',
      checkInAt: checkInMorning,
      checkOutAt: checkOutAfternoon,
      totalMinutes: 455,
    },
    {
      studentId: students[2]._id,
      date: today,
      status: 'absent',
      absentReason: 'Medical appointment',
    },
  ]);

  await DailyTask.insertMany([
    {
      studentId: students[0]._id,
      date: today,
      title: 'Build MongoDB Atlas REST endpoints',
      description: 'Tested login JWT auth and attendance check-in state transitions.',
      category: 'Project',
      status: 'in_progress',
    },
    {
      studentId: students[1]._id,
      date: today,
      title: 'Complete Data Structures Lab 4',
      description: 'Implemented AVL tree rotations and submitted lab report.',
      category: 'Lab',
      status: 'completed',
      reviewed: true,
      adminRemark: 'Great progress on the lab report!',
    },
  ]);

  console.log('Seeded initial admin & sample student records into MongoDB Atlas.');
}

// Health check
app.get('/api/health', (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.json({ ok: true, db: dbReady ? 'connected' : 'disconnected', timestamp: new Date().toISOString() });
});

// Auth: Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password, expectedRole } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (!user) return res.status(401).json({ error: 'Invalid email or password.' });

    const valid = await bcrypt.compare(String(password), user.passwordHash);
    if (!valid) return res.status(401).json({ error: 'Invalid email or password.' });

    if (expectedRole && user.role !== expectedRole) {
      return res.status(403).json({
        error: `This account is registered as ${user.role}. Switch to the ${user.role} tab.`,
      });
    }

    return res.json({ token: signToken(user), user: serializeUser(user) });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

// Auth: Student Registration
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, rollNo, department } = req.body || {};
    if (!name || !email || !password || String(password).length < 6) {
      return res.status(400).json({
        error: 'Name, email, and a password of at least 6 characters are required.',
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const exists = await User.findOne({ email: normalizedEmail });
    if (exists) return res.status(409).json({ error: 'An account with this email already exists.' });

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'student',
      rollNo: String(rollNo || '').trim() || `ST-${Math.floor(1000 + Math.random() * 9000)}`,
      department: String(department || 'Computer Science').trim(),
    });

    return res.status(201).json({ token: signToken(user), user: serializeUser(user) });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Unable to create student account.' });
  }
});

// Student: Get today's status, tasks, and recent history
app.get('/api/student/today', requireAuth('student'), async (req, res) => {
  try {
    const date = resolveDateString(req.query.date);
    const studentId = req.auth.id;

    const [attendance, tasks, recentAttendance, recentTasks] = await Promise.all([
      Attendance.findOne({ studentId, date }).lean(),
      DailyTask.find({ studentId, date }).sort({ createdAt: -1 }).lean(),
      Attendance.find({ studentId }).sort({ date: -1 }).limit(30).lean(),
      DailyTask.find({ studentId }).sort({ date: -1, createdAt: -1 }).limit(25).lean(),
    ]);

    const streak = computePresentStreak(recentAttendance, date);
    const presentCount = recentAttendance.filter((r) => r.status === 'present').length;
    const absentCount = recentAttendance.filter((r) => r.status === 'absent').length;

    res.json({
      date,
      attendance: attendance || null,
      tasks,
      history: {
        streak,
        presentCount,
        absentCount,
        attendanceLogs: recentAttendance,
        recentTasks,
      },
    });
  } catch (err) {
    console.error('Student today error:', err);
    res.status(500).json({ error: 'Failed to load student dashboard.' });
  }
});

// Student: Mark Present / Absent / Check-In / Check-Out
app.post('/api/student/attendance', requireAuth('student'), async (req, res) => {
  try {
    const { action, absentReason, date: clientDate } = req.body || {};
    const date = resolveDateString(clientDate);
    const studentId = req.auth.id;

    const existing = await Attendance.findOne({ studentId, date });
    const result = applyAttendanceAction(existing, action, { absentReason });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }

    const updated = await Attendance.findOneAndUpdate(
      { studentId, date },
      { $set: result.patch, $setOnInsert: { studentId, date } },
      { new: true, upsert: true }
    ).lean();

    res.json({ attendance: updated });
  } catch (err) {
    console.error('Attendance error:', err);
    res.status(500).json({ error: 'Failed to update attendance.' });
  }
});

// Student: Create daily task update
app.post('/api/student/tasks', requireAuth('student'), async (req, res) => {
  try {
    const { title, description, category, status, date: clientDate } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Task title is required.' });
    }

    const task = await DailyTask.create({
      studentId: req.auth.id,
      date: resolveDateString(clientDate),
      title: String(title).trim().slice(0, 120),
      description: String(description || '').trim().slice(0, 600),
      category: ['Study', 'Project', 'Lab', 'Assignment'].includes(category) ? category : 'Project',
      status: ['in_progress', 'completed', 'blocked'].includes(status) ? status : 'in_progress',
    });

    res.status(201).json({ task });
  } catch (err) {
    console.error('Create task error:', err);
    res.status(500).json({ error: 'Failed to save task update.' });
  }
});

// Student: Update task status or details
app.patch('/api/student/tasks/:id', requireAuth('student'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }
    const task = await DailyTask.findOne({ _id: req.params.id, studentId: req.auth.id });
    if (!task) return res.status(404).json({ error: 'Task not found.' });

    const { status, title, description, category } = req.body || {};
    if (status && ['in_progress', 'completed', 'blocked'].includes(status)) task.status = status;
    if (title && String(title).trim()) task.title = String(title).trim().slice(0, 120);
    if (typeof description === 'string') task.description = description.trim().slice(0, 600);
    if (category && ['Study', 'Project', 'Lab', 'Assignment'].includes(category)) {
      task.category = category;
    }

    await task.save();
    res.json({ task });
  } catch (err) {
    console.error('Update task error:', err);
    res.status(500).json({ error: 'Failed to update task.' });
  }
});

// Student: Delete own task
app.delete('/api/student/tasks/:id', requireAuth('student'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }
    const deleted = await DailyTask.findOneAndDelete({
      _id: req.params.id,
      studentId: req.auth.id,
    });
    if (!deleted) return res.status(404).json({ error: 'Task not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete task error:', err);
    res.status(500).json({ error: 'Failed to delete task.' });
  }
});

// Admin: Overview of all students' attendance, check-in/out, and daily task updates for a date
app.get('/api/admin/overview', requireAuth('admin'), async (req, res) => {
  try {
    const date = resolveDateString(req.query.date);

    const [students, attendances, tasks] = await Promise.all([
      User.find({ role: 'student' }).select('-passwordHash').sort({ name: 1 }).lean(),
      Attendance.find({ date }).lean(),
      DailyTask.find({ date }).sort({ createdAt: -1 }).lean(),
    ]);

    const attByStudent = new Map(attendances.map((a) => [a.studentId.toString(), a]));
    const tasksByStudent = new Map();
    for (const t of tasks) {
      const sid = t.studentId.toString();
      if (!tasksByStudent.has(sid)) tasksByStudent.set(sid, []);
      tasksByStudent.get(sid).push(t);
    }

    const items = students.map((s) => {
      const id = s._id.toString();
      return {
        student: { ...s, id },
        attendance: attByStudent.get(id) || null,
        tasks: tasksByStudent.get(id) || [],
      };
    });

    const summary = {
      totalStudents: items.length,
      present: items.filter((i) => i.attendance?.status === 'present').length,
      absent: items.filter((i) => i.attendance?.status === 'absent').length,
      checkedInActive: items.filter(
        (i) => i.attendance?.checkInAt && !i.attendance?.checkOutAt
      ).length,
      checkedOut: items.filter((i) => Boolean(i.attendance?.checkOutAt)).length,
      unmarked: items.filter((i) => !i.attendance).length,
      totalTasks: tasks.length,
      completedTasks: tasks.filter((t) => t.status === 'completed').length,
    };

    res.json({ date, summary, students: items });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

// Admin: Create a new student account
app.post('/api/admin/students', requireAuth('admin'), async (req, res) => {
  try {
    const { name, email, password, rollNo, department } = req.body || {};
    if (!name || !email || !password || String(password).length < 6) {
      return res.status(400).json({
        error: 'Name, email, and password (6+ chars) are required.',
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const exists = await User.findOne({ email: normalizedEmail });
    if (exists) return res.status(409).json({ error: 'Email already exists.' });

    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'student',
      rollNo: String(rollNo || '').trim() || `ST-${Math.floor(1000 + Math.random() * 9000)}`,
      department: String(department || 'Computer Science').trim(),
    });

    res.status(201).json({ student: serializeUser(user) });
  } catch (err) {
    console.error('Admin create student error:', err);
    res.status(500).json({ error: 'Failed to create student.' });
  }
});

// Admin: Review / add remark to a student's daily task update
app.patch('/api/admin/tasks/:id/review', requireAuth('admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }
    const { reviewed, adminRemark } = req.body || {};
    const task = await DailyTask.findById(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found.' });

    task.reviewed = reviewed !== undefined ? Boolean(reviewed) : true;
    if (typeof adminRemark === 'string') {
      task.adminRemark = adminRemark.trim().slice(0, 300);
    }
    await task.save();
    res.json({ task });
  } catch (err) {
    console.error('Admin review error:', err);
    res.status(500).json({ error: 'Failed to save review.' });
  }
});

async function start() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Missing MONGODB_URI in .env file. Copy .env.example to .env and add your Atlas URI.');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log('Connected to MongoDB Atlas');
  await seedIfEmpty();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StudentPulse API running on http://0.0.0.0:${PORT}`);
  });
}

if (require.main === module) {
  start().catch((err) => {
    console.error('Startup failed:', err);
    process.exit(1);
  });
}

module.exports = app;
