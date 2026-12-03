1. Project Overview
The objective is to develop a simple, user-friendly HRMS portal to manage and automate the company's daily HR activities.
Currently, employee information, attendance, leave management, payroll and employee records require centralised management.
The proposed HRMS portal should provide a single platform where employees can access their HR information and HR administrators can manage employee records, attendance, leaves, payroll and company policies.
The portal should be designed primarily for a Work From Home (WFH) working environment.
2. Project Objectives
The main objectives are:
Maintain a centralised employee database.
Automate employee attendance tracking.
Simplify leave applications and approvals.
Maintain employee joining, probation and exit records.
Generate monthly payroll information and salary slips.
Maintain employee documents digitally.
Provide employees access to their personal HR information.
Reduce manual HR administration and Excel-based tracking.
Provide HR with reports and dashboards.
3. User Roles and Access Permissions
The portal should have four primary user roles.
A. Super Admin
Complete access to the HRMS portal.
Create and manage HR/Admin accounts.
Configure company settings.
Manage access permissions.
View all employee and HR data.
B. HR Admin
Add, edit and manage employee records.
Manage attendance and leave.
Update employee status.
Manage payroll information.
Upload employee documents.
Generate HR reports.
Manage company policies.
C. Reporting Manager
View assigned team members.
View team attendance.
Approve or reject leave applications.
View team leave calendar.
View relevant employee information.
D. Employee
Login to personal dashboard.
View personal profile.
Mark daily attendance.
Apply for leave.
Check leave balance.
View attendance history.
Download salary slips.
Access company policies.
Update permitted personal information.
Access should be role-based so employees cannot access another employee's confidential information.

4. Functional Modules
MODULE 1: Employee Management
This module will maintain the Master Employee Database.
Employee information fields:
Personal Information:
Employee ID (Auto-generated)
Full Name
Date of Birth
Gender
Personal Email ID
Contact Number
Current Address
Emergency Contact
Employment Information:
Date of Joining
Department
Designation
Reporting Manager
Employment Type
Work Location
Probation Period
Confirmation Date
Employee Status
Bank and Payroll Information:
Bank Name
Account Number
IFSC Code
PAN Number
UAN Number (if applicable)
Salary Details
Document Information:
Resume
Aadhaar (where required)
PAN Card
Educational Certificates
Offer Letter
Appointment Letter
Other Employment Documents
Employee Status Options:
Offered
Joined
Probation
Active
Notice Period
Resigned
Terminated
Relieved
Important Business Rule:
The standard probation period will be 45 days.
The system should automatically calculate the probation completion date using the employee's joining date.
After 45 days, the employee should become eligible for confirmation. However, the HR Admin must confirm the employee's status before it changes to Active.
The system should generate a notification to HR before the probation completion date.
MODULE 2: Attendance Management
Since the company follows a Work From Home model, attendance should be recorded through the employee portal.
Employee Attendance Features:
Check-In button
Check-Out button
Automatic date and time recording
Daily working hours calculation
Break duration (optional)
Attendance history
Monthly attendance summary
Attendance Status:
Present
Absent
Half Day
On Leave
Weekly Off
Holiday
Attendance Business Rules:
Employees can mark their attendance through their individual login.
Check-in and check-out timestamps should be automatically recorded.
Employees should not be able to mark duplicate check-ins.
Employees should be able to submit attendance correction requests.
HR Admin should be able to modify attendance with an audit record.
Attendance should be calculated monthly.
The company working hours, attendance cut-off and grace period should be configurable by HR.
MODULE 3: Leave Management
Employees should be able to apply for leave through their dashboard.
Leave Types:
Sick Leave (SL)
Earned/Privilege Leave (EL/PL)
Unpaid Leave (LWP)
Leave entitlements should be configurable by HR.
Employee Features:
Apply for leave.
Select leave type.
Select start and end dates.
Enter reason for leave.
Upload supporting documents if required.
View available leave balance.
View leave application history.
Cancel pending leave requests.
HR/Manager Features:
Approve leave.
Reject leave.
Add comments.
View team leave calendar.
Adjust leave balances.
View monthly leave reports.
Leave Workflow:
Employee submits leave request → Reporting Manager receives notification → Manager approves/rejects → Employee receives notification → Leave balance updates automatically after approval.
For employees without an assigned reporting manager, HR Admin should handle approvals.
MODULE 4: Payroll Management
The payroll module should help HR manage monthly employee salaries.
Employee Salary Structure:
Basic Salary
House Rent Allowance (HRA)
Conveyance Allowance
Special Allowance
Other Allowances
Gross Salary
Employee PF Contribution (if applicable)
Professional Tax (if applicable)
TDS (if applicable)
Other Deductions
Net Salary
Payroll Features:
Maintain employee salary structures.
Calculate monthly gross salary.
Calculate applicable deductions.
Consider unpaid leave for salary adjustments.
Generate monthly payroll sheets.
Generate individual salary slips.
Allow HR to review and approve payroll.
Allow employees to download their salary slips.
Payroll Workflow:
HR enters/reviews salary details → Attendance and unpaid leave data is considered → Payroll is calculated → HR reviews payroll → Payroll is approved → Salary slips are generated.
Statutory calculations should be configurable according to applicable Indian regulations and reviewed by the company's payroll/accounting professional.
MODULE 5: Employee Document Management
HR should be able to upload, store and manage employee documents.
Documents should be categorised as:
Resume
Offer Letter
Appointment Letter
Identity Documents
Educational Certificates
Salary Slips
Experience Letter
Relieving Letter
Other Documents
Employees should be able to view and download documents permitted for their role.
Sensitive documents should only be accessible to authorised HR/Admin users.
MODULE 6: Employee Exit Management
This module will help HR manage employee resignations and exits.
Features:
Employee resignation submission or HR-recorded resignation.
Resignation date.
Last working day.
Notice period tracking.
Exit interview status.
Company asset clearance.
Full and final settlement status.
Relieving letter upload.
Employee status update to Relieved.
MODULE 7: Company Policies and Announcements
HR should be able to upload company policies and communicate important updates.
Features:
Employee Handbook.
Work From Home Policy.
Attendance Policy.
Leave Policy.
Code of Conduct.
Holiday Calendar.
Important HR announcements.
Employees should be able to access the latest policies through their dashboard.
HR should also be able to track employee acknowledgement of important policies.

5. Dashboard Requirements
Employee Dashboard
The employee dashboard should display:
Welcome message.
Employee name and ID.
Today's attendance status.
Check-In / Check-Out buttons.
Current month's attendance summary.
Available leave balance.
Apply for Leave button.
Recent leave applications.
Latest salary slip.
Company announcements.
HR Admin Dashboard
The HR dashboard should display:
Total Employees.
Active Employees.
Employees on Probation.
Employees on Leave Today.
Employees on Notice Period.
Pending Leave Approvals.
Attendance Summary.
Upcoming Probation Confirmations.
Upcoming Employee Birthdays.
Monthly Payroll Status.
Manager Dashboard
The manager dashboard should display:
Total Team Members.
Employees Present Today.
Employees on Leave.
Pending Leave Requests.
Team Attendance Summary.

6. Notifications and Reminders
The system should generate notifications for:

Event
Notification Recipient
New employee added
HR Admin
Leave application submitted
Reporting Manager
Leave approved/rejected
Employee
Attendance correction requested
HR Admin
Probation completion approaching
HR Admin
Employee resignation submitted
Reporting Manager & HR Admin
Monthly payroll ready for review
HR Admin
New company policy uploaded
All Employees 

Notifications can initially be available within the portal. Email notifications can be included as an additional feature.

7. Reports and Exports
The HR Admin should be able to generate and download reports in Excel/PDF format.
Required reports:
Employee Master Report.
Monthly Attendance Report.
Monthly Leave Report.
Employee Leave Balance Report.
Payroll Summary Report.
Probation Employee Report.
Employee Joining Report.
Employee Exit Report.
Reports should support filters such as employee name, department, date range and employment status.

