
const express = require("express");
const router = express.Router();

const {
    createComment,
    getComments,
    updateComment,
    deleteComment
} = require("../controllers/commentController");

const authMiddleware = require("../middleware/authMiddleware");

/**
 * @swagger
 * tags:
 *   - name: Comments
 *     description: Ticket comment management APIs
 */

/**
 * @swagger
 * /api/tickets/{ticketId}/comments:
 *   post:
 *     summary: Add a comment to a ticket
 *     description: |
 *       Creates a new comment for an existing ticket.
 *
 *       Access Rules:
 *       - The authenticated user must belong to the ticket's project.
 *       - The comment author is taken from the authenticated user.
 *       - Comment creation is recorded in ticket activities.
 *       - The ticket creator and assigned employee are notified,
 *         excluding the user who added the comment.
 *
 *     tags:
 *       - Comments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: UUID of the ticket.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - content
 *             additionalProperties: false
 *             properties:
 *               content:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 5000
 *                 example: I have started working on this task.
 *           example:
 *             content: I have started working on this task.
 *     responses:
 *       201:
 *         description: Comment added successfully.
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
 *                   example: Comment added successfully.
 *                 warnings:
 *                   type: array
 *                   items:
 *                     type: string
 *                   description: Optional warnings if activity or notification logging fails.
 *                 data:
 *                   type: object
 *                   properties:
 *                     comment_id:
 *                       type: string
 *                       format: uuid
 *                     ticket_id:
 *                       type: string
 *                       format: uuid
 *                     user_id:
 *                       type: string
 *                       format: uuid
 *                     content:
 *                       type: string
 *                     created_at:
 *                       type: string
 *                       format: date-time
 *       400:
 *         description: Invalid ticket ID or comment content.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: User is not a member of the ticket's project.
 *       404:
 *         description: Ticket not found.
 *       500:
 *         description: Internal server error.
 *
 *   get:
 *     summary: Get all comments for a ticket
 *     description: |
 *       Retrieves all active comments associated with a ticket.
 *
 *       Access Rules:
 *       - The authenticated user must belong to the ticket's project.
 *       - Soft-deleted comments are excluded.
 *       - Each comment includes its author's details.
 *
 *     tags:
 *       - Comments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: UUID of the ticket.
 *     responses:
 *       200:
 *         description: Comments retrieved successfully.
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
 *                   example: Comments retrieved successfully.
 *                 count:
 *                   type: integer
 *                   example: 2
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       comment_id:
 *                         type: string
 *                         format: uuid
 *                       ticket_id:
 *                         type: string
 *                         format: uuid
 *                       user_id:
 *                         type: string
 *                         format: uuid
 *                       content:
 *                         type: string
 *                         example: I have started working on this task.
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
 *                       author:
 *                         type: object
 *                         nullable: true
 *                         properties:
 *                           user_id:
 *                             type: string
 *                             format: uuid
 *                           name:
 *                             type: string
 *                           email:
 *                             type: string
 *                             format: email
 *       400:
 *         description: Invalid ticket ID.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: User is not a member of the ticket's project.
 *       404:
 *         description: Ticket not found.
 *       500:
 *         description: Internal server error.
 */

/**
 * @swagger
 * /api/tickets/{ticketId}/comments/{commentId}:
 *   put:
 *     summary: Update a comment
 *     description: |
 *       Updates the content of an existing comment.
 *
 *       Access Rules:
 *       - The authenticated user must belong to the ticket's project.
 *       - Only the original comment author can edit the comment.
 *       - Deleted comments cannot be updated.
 *       - The edit is recorded in ticket activities.
 *
 *     tags:
 *       - Comments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: UUID of the ticket.
 *       - in: path
 *         name: commentId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: UUID of the comment.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - content
 *             additionalProperties: false
 *             properties:
 *               content:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 5000
 *                 example: The login API implementation is completed.
 *           example:
 *             content: The login API implementation is completed.
 *     responses:
 *       200:
 *         description: Comment updated successfully or no changes detected.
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
 *                   example: Comment updated successfully.
 *                 warnings:
 *                   type: array
 *                   items:
 *                     type: string
 *                 data:
 *                   type: object
 *                   description: Updated comment record.
 *       400:
 *         description: Invalid IDs or comment content.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: User is not a project member or is not the comment author.
 *       404:
 *         description: Ticket or comment not found.
 *       500:
 *         description: Internal server error.
 *
 *   delete:
 *     summary: Soft-delete a comment
 *     description: |
 *       Soft-deletes an existing comment by setting deleted_at.
 *       The comment is not physically removed from the database.
 *
 *       Access Rules:
 *       - The authenticated user must belong to the ticket's project.
 *       - Only the original comment author can delete the comment.
 *       - The deletion is recorded in ticket activities.
 *
 *     tags:
 *       - Comments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: UUID of the ticket.
 *       - in: path
 *         name: commentId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: UUID of the comment.
 *     responses:
 *       200:
 *         description: Comment deleted successfully.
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
 *                   example: Comment deleted successfully.
 *                 warnings:
 *                   type: array
 *                   items:
 *                     type: string
 *                 data:
 *                   type: object
 *                   description: Soft-deleted comment record.
 *       400:
 *         description: Invalid ticket ID or comment ID.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: User is not a project member or is not the comment author.
 *       404:
 *         description: Ticket or comment not found.
 *       500:
 *         description: Internal server error.
 */

// Create a comment.
router.post("/:ticketId/comments", authMiddleware, createComment);

// Get all comments for a ticket.
router.get("/:ticketId/comments", authMiddleware, getComments);

// Update a comment.
router.put("/:ticketId/comments/:commentId", authMiddleware, updateComment);

// Soft-delete a comment.
router.delete("/:ticketId/comments/:commentId", authMiddleware, deleteComment);

module.exports = router;
