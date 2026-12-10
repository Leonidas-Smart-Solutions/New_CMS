import {
  ArrowLeftRight, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Plane, Sun, Upload, Bell, Briefcase, CalendarCheck, CalendarClock, CalendarDays, ChartColumn, ChevronLeft, ChevronRight, CircleCheck, FileText,
  CircleX, Clock, Download, Eye, EyeOff, FileSpreadsheet, Handshake, Inbox, IndianRupee, LayoutDashboard, LogIn, LogOut, Mail, MapPin, Menu,
  MessageSquare, PhoneCall, Printer, Search, Settings, ShieldCheck, Sparkles, StickyNote, Target, TrendingUp, UserCheck, UserPlus, Users,
  Video, Wallet, X,
  type LucideIcon,
} from "lucide-react";

/**
 * One registry of icons, referenced by name. Names are plain strings, so server components
 * (and config such as the nav list) can pass them to client components.
 */
const ICONS = {
  dashboard: LayoutDashboard,
  leads: Target,
  assignment: ArrowLeftRight,
  followups: PhoneCall,
  appointments: CalendarDays,
  clients: Briefcase,
  reports: ChartColumn,
  employees: Users,
  settings: Settings,
  bell: Bell,
  menu: Menu,
  close: X,
  logout: LogOut,
  shield: ShieldCheck,
  search: Search,
  eye: Eye,
  eyeOff: EyeOff,
  inbox: Inbox,
  prev: ChevronLeft,
  next: ChevronRight,
  video: Video,
  pin: MapPin,
  // Activity / metric icons
  call: PhoneCall,
  email: Mail,
  meeting: Handshake,
  appointment: CalendarCheck,
  note: StickyNote,
  status_change: Sparkles,
  follow_up: Clock,
  assignment_done: UserCheck,
  new: UserPlus,
  message: MessageSquare,
  converted: CircleCheck,
  lost: CircleX,
  trend: TrendingUp,
  import: FileSpreadsheet,
  // HR
  attendance: CalendarClock,
  payroll: Wallet,
  checkIn: LogIn,
  checkOut: LogOut,
  rupee: IndianRupee,
  print: Printer,
  download: Download,
  leave: Plane,
  upload: Upload,
  file: FileText,
  sun: Sun,
  moon: Moon,
  monitor: Monitor,
  collapse: PanelLeftClose,
  expand: PanelLeftOpen,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, className = "h-4 w-4" }: { name: IconName; className?: string }) {
  const Svg = ICONS[name];
  return <Svg className={className} aria-hidden strokeWidth={2} />;
}

/** Activity types → icon names (activity "assignment" uses its own icon to avoid clashing with nav). */
export const activityIcon = (type: string): IconName =>
  type === "assignment" ? "assignment_done" : type in ICONS ? (type as IconName) : "note";
