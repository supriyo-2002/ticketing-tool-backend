
const express = require("express");
const router = express.Router();

// Import activity and history controllers.
const {
    getGlobalActivities,
    getTicketActivities,
    getTicketHistory
} = require("../controllers/ticketActivityController");

// Import authentication middleware.
const authMiddleware = require("../middleware/authMiddleware");

/**
 * @swagger
 * tags:
 *   name: Ticket Activities
 *   description: APIs for global activity feeds, ticket timelines, and field-level history
 */


/**
 * =====================================================
 * GLOBAL ACTIVITY FEED
 * GET /api/tickets/activities
 * =====================================================
 */

/**
 * @swagger
 * /api/tickets/activities:
 *   get:
 *     summary: Get global activity feed
 *     description: Retrieves recent activities across all accessible projects, Stories, and Tasks. Admins can view activities across their organization, while employees can view activities from projects they belong to. Deleted tickets and comment events are excluded.
 *     tags: [Ticket Activities]
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 20
 *           minimum: 1
 *           maximum: 100
 *         description: Number of activity records to retrieve.
 *
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           default: 0
 *           minimum: 0
 *         description: Number of records to skip.
 *
 *       - in: query
 *         name: projectId
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Filter activities by project ID.
 *
 *       - in: query
 *         name: activityType
 *         schema:
 *           type: string
 *         description: Filter by activity type, such as STATUS_CHANGED or PRIORITY_CHANGED.
 *
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Retrieve activities created on or after this date.
 *
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Retrieve activities created on or before this date.
 *
 *     responses:
 *       200:
 *         description: Global activities retrieved successfully.
 *
 *       400:
 *         description: Invalid pagination values, project ID, or date filters.
 *
 *       401:
 *         description: Unauthorized.
 *
 *       403:
 *         description: User is not authorized to view activities.
 *
 *       500:
 *         description: Internal server error.
 */
router.get(
    "/activities",
    authMiddleware,
    getGlobalActivities
);


/**
 * =====================================================
 * INDIVIDUAL TICKET ACTIVITY TIMELINE
 * GET /api/tickets/:ticketId/activities
 * =====================================================
 */

/**
 * @swagger
 * /api/tickets/{ticketId}/activities:
 *   get:
 *     summary: Get ticket activity timeline
 *     description: Retrieves the activity timeline of a specific Story or Task, including creation, assignment, status changes, priority changes, and other recorded events.
 *     tags: [Ticket Activities]
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Ticket, Story, or Task ID.
 *
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *           minimum: 1
 *           maximum: 200
 *         description: Number of activity records to retrieve.
 *
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           default: 0
 *           minimum: 0
 *         description: Number of records to skip.
 *
 *     responses:
 *       200:
 *         description: Ticket activities retrieved successfully.
 *
 *       400:
 *         description: Invalid ticket ID or pagination values.
 *
 *       401:
 *         description: Unauthorized.
 *
 *       403:
 *         description: User is not a member of this project.
 *
 *       404:
 *         description: Ticket not found.
 *
 *       500:
 *         description: Internal server error.
 */
router.get(
    "/:ticketId/activities",
    authMiddleware,
    getTicketActivities
);


/**
 * =====================================================
 * INDIVIDUAL TICKET FIELD HISTORY
 * GET /api/tickets/:ticketId/history
 * =====================================================
 */

/**
 * @swagger
 * /api/tickets/{ticketId}/history:
 *   get:
 *     summary: Get ticket field history
 *     description: Retrieves field-level changes for a specific Story or Task, including the field name, previous value, new value, and user who made the change.
 *     tags: [Ticket Activities]
 *     security:
 *       - bearerAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Ticket, Story, or Task ID.
 *
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *           minimum: 1
 *           maximum: 200
 *         description: Number of history records to retrieve.
 *
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           default: 0
 *           minimum: 0
 *         description: Number of records to skip.
 *
 *     responses:
 *       200:
 *         description: Ticket history retrieved successfully.
 *
 *       400:
 *         description: Invalid ticket ID or pagination values.
 *
 *       401:
 *         description: Unauthorized.
 *
 *       403:
 *         description: User is not a member of this project.
 *
 *       404:
 *         description: Ticket not found.
 *
 *       500:
 *         description: Internal server error.
 */
router.get(
    "/:ticketId/history",
    authMiddleware,
    getTicketHistory
);


// Export the router.
module.exports = router;
