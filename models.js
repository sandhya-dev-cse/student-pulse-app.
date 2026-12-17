const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['student', 'admin'], required: true },
    rollNo: { type: String, default: '', trim: true },
    department: { type: String, default: 'Computer Science', trim: true },
  },
  { timestamps: true }
);

const attendanceSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    status: { type: String, enum: ['present', 'absent'], required: true },
    absentReason: { type: String, default: '' },
    checkInAt: { type: Date, default: null },
    checkOutAt: { type: Date, default: null },
    totalMinutes: { type: Number, default: 0 },
  },
  { timestamps: true }
);

attendanceSchema.index({ studentId: 1, date: 1 }, { unique: true });

const dailyTaskSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', trim: true, maxlength: 600 },
    category: {
      type: String,
      enum: ['Study', 'Project', 'Lab', 'Assignment'],
      default: 'Project',
    },
    status: {
      type: String,
      enum: ['in_progress', 'completed', 'blocked'],
      default: 'in_progress',
    },
    reviewed: { type: Boolean, default: false },
    adminRemark: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

dailyTaskSchema.index({ studentId: 1, date: -1 });

module.exports = {
  User: mongoose.model('User', userSchema),
  Attendance: mongoose.model('Attendance', attendanceSchema),
  DailyTask: mongoose.model('DailyTask', dailyTaskSchema),
};
