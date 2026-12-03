
const express = require("express");
const router = express.Router();

const {
  createTicket,
  getTickets,
  getTicketById,
  updateTicket,
  deleteTicket,
  updateTicketStatus
} = require("../controllers/ticketControllers");

const authMiddleware = require("../middleware/authMiddleware");

/**
 * @swagger
 * tags:
 *   - name: Tickets
 *     description: Ticket management APIs
 */

/**
 * @swagger
 * /api/tickets:
 *   get:
 *     summary: Get all accessible tickets
 *     description: |
 *       Retrieves tickets from the authenticated user's organization.
 *
 *       Access Rules:
 *       - ADMIN can view all tickets in their organization.
 *       - EMPLOYEE can view tickets only from projects they belong to.
 *       - Soft-deleted tickets are excluded.
 *
 *       Supported Features:
 *       - Retrieve all accessible Stories and Tasks.
 *       - Filter by project, assignee, status, priority, and ticket type.
 *       - Retrieve tickets assigned to the logged-in user.
 *       - Retrieve tickets created by the logged-in user.
 *       - Retrieve independent Tasks.
 *       - Retrieve Tasks belonging to a specific Story.
 *       - Search tickets by title.
 *       - Pagination using limit and offset.
 *
 *       Additional Response Fields:
 *       - parent_story: Parent Story details for a Task, or null.
 *       - child_task_count: Number of active child Tasks for a Story.
 *
 *     tags:
 *       - Tickets
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: project_id
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Filter tickets by project ID.
 *
 *       - in: query
 *         name: assigned_to
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Filter tickets by assigned employee.
 *
 *       - in: query
 *         name: my_tickets
 *         schema:
 *           type: boolean
 *         description: Set true to retrieve Tasks assigned to the logged-in user.
 *
 *       - in: query
 *         name: created_by_me
 *         schema:
 *           type: boolean
 *         description: Set true to retrieve tickets created by the logged-in user.
 *
 *       - in: query
 *         name: status_id
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Filter tickets by status.
 *
 *       - in: query
 *         name: priority_id
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Filter tickets by priority.
 *
 *       - in: query
 *         name: ticket_type
 *         schema:
 *           type: string
 *           enum: [STORY, TASK]
 *         description: Filter by Story or Task.
 *
 *       - in: query
 *         name: parent_ticket_id
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Retrieve Tasks belonging to a specific parent Story.
 *
 *       - in: query
 *         name: independent
 *         schema:
 *           type: boolean
 *         description: Set true to retrieve independent Tasks without a parent Story.
 *
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *           maxLength: 100
 *         description: Search tickets by title.
 *
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 200
 *           default: 100
 *         description: Number of tickets to return per page.
 *
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           minimum: 0
 *           default: 0
 *         description: Number of matching tickets to skip.
 *
 *     responses:
 *       200:
 *         description: Tickets retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Tickets retrieved successfully.
 *                 count:
 *                   type: integer
 *                   example: 10
 *                 total:
 *                   type: integer
 *                   example: 25
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     limit:
 *                       type: integer
 *                       example: 100
 *                     offset:
 *                       type: integer
 *                       example: 0
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       ticket_id:
 *                         type: string
 *                         format: uuid
 *                       project_id:
 *                         type: string
 *                         format: uuid
 *                       ticket_type:
 *                         type: string
 *                         enum: [STORY, TASK]
 *                       title:
 *                         type: string
 *                         example: Implement Login API
 *                       description:
 *                         type: string
 *                         nullable: true
 *                       status_id:
 *                         type: string
 *                         format: uuid
 *                       priority_id:
 *                         type: string
 *                         format: uuid
 *                       assigned_to:
 *                         type: string
 *                         format: uuid
 *                         nullable: true
 *                       parent_ticket_id:
 *                         type: string
 *                         format: uuid
 *                         nullable: true
 *                       parent_story:
 *                         type: object
 *                         nullable: true
 *                         properties:
 *                           ticket_id:
 *                             type: string
 *                             format: uuid
 *                           title:
 *                             type: string
 *                           ticket_type:
 *                             type: string
 *                             example: STORY
 *                       child_task_count:
 *                         type: integer
 *                       created_by:
 *                         type: string
 *                         format: uuid
 *                       due_date:
 *                         type: string
 *                         format: date
 *                         nullable: true
 *                       created_at:
 *                         type: string
 *                         format: date-time
 *                       updated_at:
 *                         type: string
 *                         format: date-time
 *                       deleted_at:
 *                         type: string
 *                         format: date-time
 *                         nullable: true
 *
 *       400:
 *         description: Invalid query parameters.
 *         content:
 *           application/json:
 *             examples:
 *               invalidUUID:
 *                 value:
 *                   success: false
 *                   message: Invalid project_id.
 *               invalidTicketType:
 *                 value:
 *                   success: false
 *                   message: ticket_type must be either STORY or TASK.
 *               invalidPagination:
 *                 value:
 *                   success: false
 *                   message: limit must be an integer between 1 and 200.
 *       401:
 *         description: Authentication required.
 *       500:
 *         description: Server error.
 *
 *   post:
 *     summary: Create a Story or Task
 *     description: Creates a new ticket in a project accessible to the authenticated user.
 *     tags:
 *       - Tickets
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - project_id
 *               - title
 *             properties:
 *               project_id:
 *                 type: string
 *                 format: uuid
 *               ticket_type:
 *                 type: string
 *                 enum: [STORY, TASK]
 *                 default: TASK
 *               title:
 *                 type: string
 *                 example: Implement Login API
 *               description:
 *                 type: string
 *                 nullable: true
 *               status_id:
 *                 type: string
 *                 format: uuid
 *               priority_id:
 *                 type: string
 *                 format: uuid
 *               assigned_to:
 *                 type: string
 *                 format: uuid
 *                 nullable: true
 *               parent_ticket_id:
 *                 type: string
 *                 format: uuid
 *                 nullable: true
 *               due_date:
 *                 type: string
 *                 format: date
 *                 nullable: true
 *           examples:
 *             createStory:
 *               summary: Create a Story
 *               value:
 *                 project_id: 11111111-1111-4111-8111-111111111111
 *                 ticket_type: STORY
 *                 title: User Authentication
 *                 description: Implement user authentication functionality.
 *                 status_id: f05ea9ce-c78b-4913-98d6-96b1b0acbb22
 *                 priority_id: 22945abd-c2cc-49d9-a2ea-35f9d27a44fc
 *             createTask:
 *               summary: Create a Task under a Story
 *               value:
 *                 project_id: 11111111-1111-4111-8111-111111111111
 *                 ticket_type: TASK
 *                 title: Create Login API
 *                 description: Develop the login endpoint.
 *                 status_id: f05ea9ce-c78b-4913-98d6-96b1b0acbb22
 *                 priority_id: 22945abd-c2cc-49d9-a2ea-35f9d27a44fc
 *                 parent_ticket_id: f45ae6a2-41db-47c5-bb09-fced5faf4bad
 *                 assigned_to: 66a15c11-4bd6-46b7-9d66-1df82e4cda31
 *     responses:
 *       201:
 *         description: Ticket created successfully.
 *       400:
 *         description: Invalid input or ticket relationship.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: User does not have access to the project.
 *       404:
 *         description: Project, status, priority, parent Story, or assignee not found.
 *       500:
 *         description: Server error.
 */

/**
 * @swagger
 * /api/tickets/{ticketId}:
 *   get:
 *     summary: Get a ticket by ID
 *     description: |
 *       Retrieves ticket details, status, priority, project, creator,
 *       assignee, parent Story, child Tasks, comments, activities, and history.
 *       Soft-deleted tickets are excluded.
 *     tags:
 *       - Tickets
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Ticket UUID.
 *     responses:
 *       200:
 *         description: Ticket details retrieved successfully.
 *       400:
 *         description: Invalid ticket ID.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: User does not have access to this ticket.
 *       404:
 *         description: Ticket not found.
 *       500:
 *         description: Server error.
 *
 *   put:
 *     summary: Update a ticket
 *     description: |
 *       Updates selected ticket fields. Only send the fields that need to change.
 *
 *       Story and Task rules:
 *       - Stories cannot have a parent Story or an assignee.
 *       - Tasks can be independent or associated with a Story.
 *       - A Task can only be associated with an active Story in the same project and organization.
 *       - Set parent_ticket_id to null to detach a Task from its Story.
 *       - Set assigned_to to null to unassign a Task.
 *
 *       Use PATCH /api/tickets/{ticketId}/status for Kanban status changes.
 *     tags:
 *       - Tickets
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Ticket UUID.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             minProperties: 1
 *             additionalProperties: false
 *             properties:
 *               title:
 *                 type: string
 *                 example: Fix login authentication issue
 *               description:
 *                 type: string
 *                 nullable: true
 *               status_id:
 *                 type: string
 *                 format: uuid
 *                 description: Status UUID. For Kanban drag-and-drop, use the dedicated PATCH endpoint.
 *               priority_id:
 *                 type: string
 *                 format: uuid
 *               assigned_to:
 *                 type: string
 *                 format: uuid
 *                 nullable: true
 *               due_date:
 *                 type: string
 *                 format: date
 *                 nullable: true
 *               parent_ticket_id:
 *                 type: string
 *                 format: uuid
 *                 nullable: true
 *           examples:
 *             updateTicket:
 *               summary: Update ticket details
 *               value:
 *                 title: Fix login authentication issue
 *                 description: Investigate the login validation problem.
 *             assignTask:
 *               summary: Assign a Task
 *               value:
 *                 assigned_to: 66a15c11-4bd6-46b7-9d66-1df82e4cda31
 *             attachTaskToStory:
 *               summary: Attach a Task to a Story
 *               value:
 *                 parent_ticket_id: f45ae6a2-41db-47c5-bb09-fced5faf4bad
 *             detachTaskFromStory:
 *               summary: Detach a Task from a Story
 *               value:
 *                 parent_ticket_id: null
 *     responses:
 *       200:
 *         description: Ticket updated successfully.
 *       400:
 *         description: Invalid input, invalid parent Story, or no changes detected.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: User does not have access to this ticket.
 *       404:
 *         description: Ticket not found.
 *       500:
 *         description: Server error.
 *
 *   delete:
 *     summary: Soft-delete a ticket
 *     description: |
 *       Marks a ticket as deleted by setting deleted_at.
 *       The ticket is not physically removed from the database.
 *       A Story cannot be deleted while it has active child Tasks.
 *     tags:
 *       - Tickets
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Ticket UUID.
 *     responses:
 *       200:
 *         description: Ticket soft-deleted successfully.
 *       400:
 *         description: Invalid ticket ID or Story has active child Tasks.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: User does not have access to this ticket.
 *       404:
 *         description: Ticket not found.
 *       500:
 *         description: Server error.
 */

/**
 * @swagger
 * /api/tickets/{ticketId}/status:
 *   patch:
 *     summary: Update ticket status
 *     description: |
 *       Updates only the status_id of an existing ticket.
 *       This endpoint is designed for Kanban board drag-and-drop.
 *
 *       The authenticated user must be a member of the ticket's project.
 *       The ticket must belong to the user's organization and must not be deleted.
 *
 *       This endpoint also records the status change in ticket history
 *       and ticket activity, and notifies the assigned employee when applicable.
 *     tags:
 *       - Tickets
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: UUID of the ticket to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - status_id
 *             additionalProperties: false
 *             properties:
 *               status_id:
 *                 type: string
 *                 format: uuid
 *                 description: UUID of the new status.
 *                 example: f05ea9ce-c78b-4913-98d6-96b1b0acbb22
 *           example:
 *             status_id: f05ea9ce-c78b-4913-98d6-96b1b0acbb22
 *     responses:
 *       200:
 *         description: Ticket status updated successfully, or ticket already has the selected status.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Ticket status updated successfully.
 *                 warnings:
 *                   type: array
 *                   items:
 *                     type: string
 *                   description: Optional warnings if history, activity, or notification logging fails.
 *                 data:
 *                   type: object
 *                   description: Updated ticket record.
 *       400:
 *         description: Invalid ticket ID or status ID.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: User is not a member of the ticket's project.
 *       404:
 *         description: Ticket or selected status not found.
 *       500:
 *         description: Internal server error.
 */

// Ticket routes.
router.post("/", authMiddleware, createTicket);
router.get("/", authMiddleware, getTickets);
router.get("/:ticketId", authMiddleware, getTicketById);
router.put("/:ticketId", authMiddleware, updateTicket);
router.delete("/:ticketId", authMiddleware, deleteTicket);

// Update only the ticket status (Kanban drag-and-drop).
router.patch("/:ticketId/status", authMiddleware, updateTicketStatus);

module.exports = router;
