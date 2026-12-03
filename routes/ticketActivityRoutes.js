
const express = require("express");
const router = express.Router();

// Import activity and history controllers.
const {
    getTicketActivities,
    getTicketHistory
} = require("../controllers/ticketActivityController");

// Import authentication middleware.
const authMiddleware = require("../middleware/authMiddleware");

/**
 * @swagger
 * tags:
 *   name: Ticket Activities
 *   description: APIs for retrieving ticket activities and field-level history
 */

/**
 * @swagger
 * /api/tickets/{ticketId}/activities:
 *   get:
 *     summary: Get ticket activity timeline
 *     description: Retrieves the activity timeline of a ticket, including creation, assignment, status changes, priority changes, comments, and other recorded events.
 *     tags: [Ticket Activities]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Ticket ID
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *           minimum: 1
 *           maximum: 200
 *         description: Number of activity records to retrieve
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           default: 0
 *           minimum: 0
 *         description: Number of records to skip
 *     responses:
 *       200:
 *         description: Ticket activities retrieved successfully
 *       400:
 *         description: Invalid ticket ID or pagination values
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: User is not a member of this project
 *       404:
 *         description: Ticket not found
 *       500:
 *         description: Internal server error
 */
router.get(
    "/:ticketId/activities",
    authMiddleware,
    getTicketActivities
);

/**
 * @swagger
 * /api/tickets/{ticketId}/history:
 *   get:
 *     summary: Get ticket field history
 *     description: Retrieves the field-level change history of a ticket, including the old value, new value, field name, and user who made the change.
 *     tags: [Ticket Activities]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Ticket ID
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *           minimum: 1
 *           maximum: 200
 *         description: Number of history records to retrieve
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           default: 0
 *           minimum: 0
 *         description: Number of records to skip
 *     responses:
 *       200:
 *         description: Ticket history retrieved successfully
 *       400:
 *         description: Invalid ticket ID or pagination values
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: User is not a member of this project
 *       404:
 *         description: Ticket not found
 *       500:
 *         description: Internal server error
 */
router.get(
    "/:ticketId/history",
    authMiddleware,
    getTicketHistory
);

// Export the router.
module.exports = router;
