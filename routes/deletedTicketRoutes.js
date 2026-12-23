
const express = require("express");
const router = express.Router();

// Import authentication middleware.
const authMiddleware = require("../middleware/authMiddleware");

// Import deleted ticket controller.
const {
  getDeletedTickets,
  restoreDeletedTicket,
  permanentlyDeleteTicket,
} = require("../controllers/deletedTicketController");

// =====================================================
// SWAGGER DOCUMENTATION
// =====================================================

/**
 * @swagger
 * tags:
 *   name: Deleted Tickets
 *   description: APIs for managing deleted tickets and Recycle Bin
 */

/**
 * @swagger
 * /api/tickets/deleted:
 *   get:
 *     summary: Get deleted tickets
 *     description: |
 *       Fetch deleted tickets from the Recycle Bin.
 *
 *       ADMIN:
 *       Can view all deleted tickets belonging to their organization.
 *
 *       EMPLOYEE:
 *       Can view only deleted tickets they originally created.
 *
 *       Supports pagination, title search, and ticket type filtering.
 *     tags: [Deleted Tickets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *           minimum: 1
 *         description: Page number
 *
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *           minimum: 1
 *           maximum: 100
 *         description: Number of tickets per page
 *
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *           maxLength: 100
 *         description: Search tickets by title
 *
 *       - in: query
 *         name: ticket_type
 *         schema:
 *           type: string
 *           enum: [STORY, TASK]
 *         description: Filter by ticket type
 *
 *     responses:
 *       200:
 *         description: Deleted tickets fetched successfully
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
 *                   example: Deleted tickets fetched successfully.
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       ticket_id:
 *                         type: string
 *                         format: uuid
 *                       title:
 *                         type: string
 *                         example: Implement Login API
 *                       ticket_type:
 *                         type: string
 *                         enum: [STORY, TASK]
 *                       project_id:
 *                         type: string
 *                         format: uuid
 *                       created_by:
 *                         type: string
 *                         format: uuid
 *                       assigned_to:
 *                         type: string
 *                         format: uuid
 *                       deleted_at:
 *                         type: string
 *                         format: date-time
 *                       deleted_by:
 *                         type: string
 *                         format: uuid
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     page:
 *                       type: integer
 *                       example: 1
 *                     limit:
 *                       type: integer
 *                       example: 10
 *                     total:
 *                       type: integer
 *                       example: 15
 *                     totalPages:
 *                       type: integer
 *                       example: 2
 *                     hasNextPage:
 *                       type: boolean
 *                       example: true
 *                     hasPreviousPage:
 *                       type: boolean
 *                       example: false
 *
 *       400:
 *         description: Invalid query parameters
 *
 *       401:
 *         description: Authentication required
 *
 *       403:
 *         description: Unauthorized access
 *
 *       500:
 *         description: Internal server error
 */

// GET deleted tickets.
router.get(
  "/deleted",
  authMiddleware,
  getDeletedTickets
);


/**
 * @swagger
 * /api/tickets/deleted/{ticketId}/restore:
 *   patch:
 *     summary: Restore a deleted ticket
 *     description: |
 *       ADMIN can restore any deleted ticket in their organization.
 *       EMPLOYEE can restore only tickets they originally created.
 *       A Task cannot be restored while its parent Story is deleted.
 *     tags: [Deleted Tickets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: ID of the deleted ticket
 *     responses:
 *       200:
 *         description: Ticket restored successfully
 *       400:
 *         description: Invalid ticket ID or parent Story is unavailable
 *       401:
 *         description: Authentication required
 *       403:
 *         description: User is not authorized to restore this ticket
 *       404:
 *         description: Deleted ticket not found
 *       409:
 *         description: Ticket was already restored
 *       500:
 *         description: Internal server error
 */
router.patch(
  "/deleted/:ticketId/restore",
  authMiddleware,
  restoreDeletedTicket
);



/**
 * @swagger
 * /api/tickets/deleted/{ticketId}/permanent:
 *   delete:
 *     summary: Permanently delete a ticket
 *     description: |
 *       Permanently deletes a ticket from the operational database
 *       after archiving its original ticket data, comments,
 *       activities, and history.
 *
 *       Only ADMIN users can perform this operation.
 *
 *       The ticket must already be soft-deleted.
 *
 *       A Story cannot be permanently deleted while Tasks
 *       still reference it. Its Tasks must be permanently
 *       deleted first.
 *     tags: [Deleted Tickets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: ID of the deleted ticket
 *     responses:
 *       200:
 *         description: Ticket permanently deleted and archived successfully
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
 *                   example: Ticket permanently deleted and archived successfully.
 *                 data:
 *                   type: object
 *                   properties:
 *                     success:
 *                       type: boolean
 *                       example: true
 *                     archive_id:
 *                       type: string
 *                       format: uuid
 *                     ticket_id:
 *                       type: string
 *                       format: uuid
 *                     permanently_deleted_by:
 *                       type: string
 *                       format: uuid
 *                     permanently_deleted_at:
 *                       type: string
 *                       format: date-time
 *       400:
 *         description: Invalid ticket ID
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Only ADMIN can permanently delete tickets
 *       404:
 *         description: Deleted ticket not found
 *       409:
 *         description: Story still has Tasks referencing it
 *       500:
 *         description: Internal server error
 */
router.delete(
  "/deleted/:ticketId/permanent",
  authMiddleware,
  permanentlyDeleteTicket
);


module.exports = router;
