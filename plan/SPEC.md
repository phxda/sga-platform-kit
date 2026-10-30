**Why and Background**  
**Vice Presidential Responsibility:** Per Senate Bylaw 3.2.2.9, the Student Body Vice President “Regularly references legislative and non-legislative work of each member to determine if they are making progress towards their goals.” The Student Body Vice President is also empowered to work with the Secretary to track and document each member’s progress and goals. 

**Guiding Questions:** The desire is to build an internal operating platform for SGA that goes beyond a project tracker. It needs to answer these five questions:

* What is SGA working on?  
* Who is responsible for each thing?  
* What has SGA communicated to the university, and what happened afterward?  
* Is the SGA making progress and where are things getting stuck?  
* What has SGA actually accomplished and where can the next administration pick up from where we left off. 

**Purpose:** Build and maintain a centralized internal platform that improves SGA’s institutional transparency, initiative tracking, communications, accountability, reporting, and continuity between legislative sessions. 

**Product Vision:**   
Information about initiatives, departmental outreach, progress, decisions, and responsibilities is often distributed among individual senators, executive members, or committees. This creates:

* Duplicated work  
* Missed follow-ups  
* Inconsistent reporting  
* Loss of institutional knowledge when individual members leave office. 

The platform should centralize information in a way that is intuitive and simple enough for senators to *actually* use consistently. Ideally, it should encourage senators to use it by providing them advantages/benefits if they use the platform. 

**Goals:** There are four main goals to this project, influenced by the guiding questions above:  
The system must accomplish four goals:

1. Institutional Visibility  
   1. Any authorized member should be able to understand, in detail, what SGA is working on across committees and branches.   
2. Operational Accountability   
   1. Every initiative should have clear ownership, affiliation(s), progress updates, and next steps, including automated reminders to initiative owners. Each initiative should follow the SMART goal model.   
3. Institutional Memory   
   1. Communications, decisions, outcomes, and supporting documents should be able to be exported and remain accessible beyond an individual member’s tenure.   
4. Measurable Performance  
   1. Leadership should be able to generate meaningful reports on individual initiatives, senators, committees, university departments, and SGA as a whole. 

**Functional and Technical Requirements**  
**Core Design Principles:** are as follows:

* Entering information should be effortless  
* Accessing and analyzing information should be efficient   
* Senators should not have to maintain separate spreadsheets or manually compile reports to do their jobs.   
* Capture information once and reuse it cleanly throughout dashboards, reports, initiative pages, communications histories, and transition documents. 

**Architecture and Design**  
**Structure and Navigation:**   
There should be a sidebar/taskbar that makes sense visually on desktop and mobile. The tabs are as follows:

| Tab | Purpose |
| :---- | :---- |
| Home Dashboard | Overview of SGA activity, progress, outcomes, and items needing attention |
| Initiatives | Central database of all SGA initiatives and projects.  |
| Communications | Centralized history of external outreach and correspondence.  |
| Committees | View of initiatives/comms organized by committees, as well as list of committee members in each committee.  |
| Contacts and Departments | Directory of university departments, administrators, and external stakeholders. |
| Reports and Analytics\* | Configurable reports on initiative outcomes, senator activity, and organizational performance |
| Calendar and Follow-Ups^ | Deadlines, meetings, commitments, and outstanding follow-ups. |
| Settings and Administration\* | Custom fields, statuses, categories, permissions, and configuration.  |

\*Only the Executive President, Executive Vice President, Executive Secretary, President of the Senate, and Vice President of the Senate should have access to these tabs. Every other role can have access to the other tabs. Only Senators should be able to add new initiatives and delete their own (they may not delete anyone else’s), and anyone else who is accessing should be view only.   
^The roles mentioned under \* should have access to everyone. Everyone else should only have access to their own. 

**Global Search:**   
There should be a global search available from every page to search for individuals, committees, initiatives, communications, departments, etc. 

**Quick Logging:**   
There should be a “+New” button for quickly creating an initiative, logging communication, adding a contact, or recording a decision. 

**Notifications:**   
SGA Members should be able to make accounts and then get notifications for assigned tasks, overdue follow-ups, and requests for updates. 

**Linking:**   
Links between related records so users can navigate from an initiative to its communications, contacts, and associated notes or linked documents quickly. 

**Specifics**  
**Home Dashboard:** Most important page. Should immediately express the state of the organization without needing to open individual records. Dashboard should be visually appealing and information-dense without being cluttered. 

1. **Organization-Wide Overview**. 

	Display summary cards for:

* Total initiatives during the selected reporting period  
* Initiatives currently in progress  
* Initiatives completed  
* Initiatives with roadblocks that require Exec/Admin attention  
* Initiatives with overdue updates  
* Active communications and pending departmental responses  
* Overdue follow-ups 

	Each card should be clickable and open the underlying records. 

**Important:** Initiative status and outcome must be separate fields. A project can be complete without being successful, and an initiative can achieve a useful outcome even if its discontinued. 

2. **Initiative Status Visualization**  
   Include a chart showing the distribution of initiatives by lifecycle status. Suggested statuses (do whatever makes sense):  
* Proposed  
* Planned   
* In Progress  
* Requires Attention  
* On Hold  
* Completed  
* Abandoned / Discontinued 

	Users with perms should be able to configure the statuses. 

3. **Work Requiring Attention**

	Show an actionable list of:

* Initiatives with overdue updates  
* Unresolved blockers  
* Comms awaiting responses  
* Overdue follow-ups  
* Initiatives without assigned individual or committee owners

4. **Filtering**

	The dashboard should support filtering by: 

* Date range  
* Committee (including Exec)  
* Senator or Individual  
* Status  
* Outcome  
* Department  
* Stakeholder 

**Initiative Management:**  
Every initiative must hav a dedicated page containing its complete history and current status. 

1. **Required Fields (SMART Goals)**  
* Unique identifierInternal (Internal but visible to them so they can use it to link comms and stuff)  
* Initiative Title\*  
* Description and intended objectives\*  
* Originating member\*  
* Lead (could be an individual or a committee)\*  
* Supporting members (again, could be individuals or committees)   
* Creation dateInternal  
* Start date, if applicable  
* Target completion date\*  
* Current Status\*  
  * Current progress summary  
* Category or Area (organize by committee or “other”)\*  
* Next action(s)  
  * Persons responsible for each and deadlines  
  * Blockers and support needed  
* Related Departments and Contacts  
* Linked Communications and Initiatives (filtering/selection view)  
* Notes  
* Final outcome and explanation\* (Required if marking as complete or abandoned, not at creation)  
* Lessons learned  
* Handoff notes

  Fields should be configurable and Exec/Senate leadership should be able to add new categories or fields without rebuilding the app. 

	Initiatives should also have a changelog. 

2. **Initiatives Views**

	Users should be able to switch between: 

* Table view  
* Kanban board organized by status (able to switch view from “led by me” to “involving me,” or for committee chairs “my committee,” or for exec/leadership every filter possible).   
* Recently Completed view (everyones\!)

**Communications and Institutional Relationship Management:**  
This is essential to prevent duplicate outreach and preserve institutional knowledge. Every meaningful interaction with a university, department, administrator, student organization, or other stakeholder should be loggable and linked to the relevant initiative. 

*It would be nice if they can screenshot an email / upload a pdf of notes or something and it autofills, but obviously that is hard…*

1. **Record Fields**  
* Unique identifierInternal but visible  
* Date and time\*  
* SGA member responsible\*  
* SGA members involved  
* Non-SGA Individual\*  
* Non-SGA Affiliation/Department  
* Communication Channel\*: Email, meeting, call, or other.   
* Subject and Purpose\* (Brief)  
* Summary of Interaction\* (Brief)   
* Response Received (if any, and who/what/when)  
* Current Status\*  
* Optional Further Details:  
  * Questions or requests raised  
  * Commitments made by either party  
  * Next action  
  * Follow-up deadline   
  * Link to original email, meeting notes, or document  
* When marked as complete:  
  * Outcome and closure notes. 

	**Duplicate Outreach Prevention:**   
Before sending outreach, a senator should be able to search a department or contact and immediately see:

* Who from SGA has communicated with them and any institutional roles (including student services departmental liaison roles)  
* What topics have already been discussed  
* Which initiatives are associated with those discussions.  
* Latest response.  
* Outstanding commitments  
* Who currently owns the relationship

  When logging outreach concerning an existing initiative or department, it would be cool if the app can suggest potentially related records. 


  **Communications Timeline:** Each department and initiative should have a chronological timeline of its interactions. E.x. opening a Dining Services contact should show all SGA comms in chronological order with the responsible senator and follow-up status visible. 


**Contacts and Departments Directory:**  
Maintain a searchable directory of university departments, administrators, offices, student organizations, and other relevant stakeholders. 

1. **Contact Page Title**:  
* Name and title  
* Department or organization  
* Official contact information  
* Relevant subject areas  
* Associated initiatives   
* Communication history  
* Outstanding requests/commitments  
* Last interaction date  
* Relationship owner, if applicable (like Student Services Liaison)  
* Notes and relevant documents. 

**User Experience**  
A senator should be able to perform common tasks immediately. 

1. **Tasks**  
* Log a communication  
* Update an initiative  
* Add a follow-up  
* Create a new initiative   
* Record a meeting outcome  
* Upload or link a document  
  A typical update should take about 30 seconds. Use sensible defaults and dropdowns so logging a routine email doesn't require an entire initiative report.   
    
2. **Personal Workspace**  
   Each senator should have a personalized page showing:  
* Assigned initiatives  
* Next actions (editable)  
* Upcoming deadlines  
* Overdue follow-ups   
* Recent communications  
* Requests for updates  
* A quick way to log work  
* Notebook  
  * Personal – not visible to exec  
  * Overall – visible to exec/senate leadership 

3. **Usability Standards**  
* Mobile-responsive design  
* Clear labels and consistent terminology  
* Minimal required fields  
* Fast search and filtering  
* Autosave or draft preservation where appropriate   
* Readable typography  
* No reliance on color alone to communicate status  
* SGA Branding   
* Consistent navigation

**Reporting and Analytics**  
Reports must be generated from the underlying records rather than manually maintained summaries. Authorized users should be able to filter, customize, export, and reuse reports. 

1. **Organization-wide Reports**  
* Initiative portfolio by status  
* Initiatives created, completed, or discontinued during a time period  
* Completion and outcome distributions  
* Initiatives by committee and policy area  
* Projects with overdue updates  
* Average time between initiation and closure   
* Other 

2. **Senator Reports**  
* Initiatives led  
* Initiative supported  
* Current assigned workload  
* Initiatives completed and documented outcomes   
* Initiatives discontinued and reasons  
* Communications logged   
* Follow-ups completed   
* Outstanding tasks  
* Progress updates submitted  
* Contributions to collaborative initiatives

	*Should be able to differentiate between work LED by the Senator v.s. SUPPORTED*

3. **Committee Reports**  
* Active initiatives  
* Completed initiatives and outcomes  
* Workload distribution  
* Outstanding actions  
* Cross-committee collaborations  
* External communications  
* Progress against committee goals

4. **Custom Report Builder**

	Authorized users should be able to select:

* Records to analyze  
* Fields or metrics to include  
* Filters and date ranges   
* Grouping dimensions  
* Chart or table format  
* Sorting and display preferences 

Ideally, reports can be saved and exported as CSV or PDF summaries. 

**Calendar, Follow-Ups, and Notifications**  
Commitments should be actionable. Every follow-up or task should have an owner, due date, status, and linked initiative or communication when applicable. 

1. **Capabilities:**  
* Calendar view  
* Upcoming and overdue task lists  
* Reminders to assigned users  
* Notifications for relevant status changes  
* Escalation or visibility for repeatedly overdue commitments  
* Configurable reminder frequency  
* Optional email or calendar integration. 

**Membership, Permissions, and Administration**

1. **Senator**  
* View organization-wide records according to permissions.   
* Create and update initiatives and communications.   
* Manage assigned tasks.   
* Access relevant reports.   
* Access relevant communication logs for Student Services Committee Departmental Liaisons.   
2. **Committee Chair**  
* Manage and view committee initiatives and assignments  
* Review committee progress  
* Generate committee reports  
3. **Executive Board and Senate Leadership (Exec \+ POTS \+ VPOTS)**  
* Organization-wide dashboards and reports  
* Oversight of initiatives, commitments, and operations.   
* Appropriate administrative permissions.   
* **Administrator Role:**  
  * Manage members, roles, settings, custom fields, workflows  
  * Configure statuses and categories  
  * Maintain application configuration.

