'use client'

import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { LocalizedText } from '@/components/providers/app-preferences'
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell, AreaChart, Area } from 'recharts'
import { AlertCircle, CheckCircle2, Clock, FileText, TrendingUp, Calendar, Users, BarChart3 } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

const attendanceData = [
  { week: 'Week 1', present: 4, absent: 1 },
  { week: 'Week 2', present: 5, absent: 0 },
  { week: 'Week 3', present: 4, absent: 1 },
  { week: 'Week 4', present: 5, absent: 0 },
  { week: 'Week 5', present: 5, absent: 0 },
]

const leaveData = [
  { name: 'Approved', value: 3, color: '#10b981' },
  { name: 'Pending', value: 2, color: '#f59e0b' },
  { name: 'Rejected', value: 1, color: '#ef4444' },
]

const classesData = [
  { name: 'CS101', enrolled: 42, capacity: 50 },
  { name: 'CS201', enrolled: 38, capacity: 40 },
  { name: 'CS301', enrolled: 33, capacity: 35 },
]

export default function DemoPage() {
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:px-8">
      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 bg-white shadow-sm border-b border-gray-200 z-50">
        <div className="max-w-full px-6 h-16 flex items-center justify-between">
          <Link href="/demo" className="flex items-center gap-2">
            <img src="/kith-mark.png" alt="" className="h-9 w-auto object-contain" />
            <span className="font-bold text-gray-900 text-lg">KïTH</span>
          </Link>
          <div className="text-sm font-medium text-gray-600">Demo - Student Dashboard</div>
        </div>
      </nav>

      <div className="mt-20">
        {/* Header */}
        <PageHeader title={<LocalizedText>Welcome back, Rajesh</LocalizedText>} description="Here&apos;s your attendance and leave overview for this semester" />

        {/* Key Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <Card className="border-0 shadow-sm hover:shadow-md transition-shadow bg-white">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-600 uppercase tracking-wide">Attendance %</h3>
                <TrendingUp className="h-5 w-5 text-green-700" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-gray-900">92.5%</span>
                <span className="text-sm text-green-700">+2.3%</span>
              </div>
              <p className="text-xs text-gray-500 mt-3">37 out of 40 classes attended</p>
            </div>
          </Card>

          <Card className="border-0 shadow-sm hover:shadow-md transition-shadow bg-white">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-600 uppercase tracking-wide">Classes</h3>
                <Calendar className="h-5 w-5 text-green-700" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-gray-900">6</span>
                <span className="text-sm text-gray-500">enrolled</span>
              </div>
              <p className="text-xs text-gray-500 mt-3">CS101, MATH201, PHY101...</p>
            </div>
          </Card>

          <Card className="border-0 shadow-sm hover:shadow-md transition-shadow bg-white">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-600 uppercase tracking-wide">Pending Leaves</h3>
                <Clock className="h-5 w-5 text-amber-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-gray-900">2</span>
                <span className="text-sm text-amber-600">awaiting</span>
              </div>
              <p className="text-xs text-gray-500 mt-3">Decision expected by Friday</p>
            </div>
          </Card>

          <Card className="border-0 shadow-sm hover:shadow-md transition-shadow bg-gradient-to-br from-green-50 to-emerald-50">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-600 uppercase tracking-wide">Status</h3>
                <CheckCircle2 className="h-5 w-5 text-green-700" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-lg font-bold text-green-700">Good Standing</span>
              </div>
              <p className="text-xs text-gray-500 mt-3">No attendance warnings</p>
            </div>
          </Card>
        </div>

        {/* Charts Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          <Card className="lg:col-span-2 border-0 shadow-sm bg-white p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-6">Attendance Trend</h2>
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={attendanceData}>
                <defs>
                  <linearGradient id="colorPresent" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="week" stroke="#6b7280" style={{ fontSize: '12px' }} />
                <YAxis stroke="#6b7280" style={{ fontSize: '12px' }} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px' }} />
                <Area type="monotone" dataKey="present" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#colorPresent)" />
              </AreaChart>
            </ResponsiveContainer>
          </Card>

          <Card className="border-0 shadow-sm bg-white p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-6">Leave Status</h2>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={leaveData}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, value }) => `${name}: ${value}`}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {leaveData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </Card>
        </div>

        {/* Recent Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 border-0 shadow-sm bg-white p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-semibold text-gray-900">Recent Leave Requests</h2>
              <a href="#" className="text-sm font-semibold text-green-700 hover:text-green-700">View all</a>
            </div>
            <div className="space-y-4">
              {[
                { date: 'Mar 15-17', type: 'Medical', status: 'Approved', icon: CheckCircle2, color: 'text-green-700' },
                { date: 'Mar 20', type: 'Personal', status: 'Pending', icon: Clock, color: 'text-amber-600' },
                { date: 'Feb 28', type: 'Sick', status: 'Approved', icon: CheckCircle2, color: 'text-green-700' },
              ].map((item, i) => (
                <div key={i} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                  <div className="flex items-center gap-3">
                    <item.icon className={`h-5 w-5 ${item.color}`} />
                    <div>
                      <p className="font-medium text-gray-900">{item.type} Leave</p>
                      <p className="text-sm text-gray-500">{item.date}</p>
                    </div>
                  </div>
                  <span className={`text-xs font-semibold px-3 py-1 rounded-full ${
                    item.status === 'Approved' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                  }`}>
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="border-0 shadow-sm bg-white p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-6">Quick Actions</h2>
            <div className="space-y-3 mb-6">
              <Button className="w-full bg-green-700 hover:bg-green-700 text-white px-4 py-3 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2">
                <FileText className="h-4 w-4" />
                New Leave Request
              </Button>
              <Button className="w-full bg-green-700 hover:bg-green-700 text-white px-4 py-3 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2">
                <Calendar className="h-4 w-4" />
                View Attendance
              </Button>
              <Button className="w-full bg-gray-200 hover:bg-gray-300 text-gray-900 px-4 py-3 rounded-lg text-sm font-semibold transition-colors">
                View Profile
              </Button>
            </div>

            <div className="p-4 bg-green-50 rounded-lg border border-green-100">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-green-700 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-green-900">Maintain Your Attendance</p>
                  <p className="text-xs text-green-700 mt-1">Keep your attendance above 75% to avoid penalties</p>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
