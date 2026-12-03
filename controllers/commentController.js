
const { supabaseAdmin } = require("../config/supabase");
const { createNotifications } = require("../services/notificationService");

// Validate UUID values before using them in database queries.
const isValidUUID = (value) => {
    const uuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    return typeof value === "string" && uuidRegex.test(value);
};

// Check whether a user belongs to the selected project.
const projectMemberExists = async (projectId, userId) => {
    const { data, error } = await supabaseAdmin
        .from("project_members")
        .select("project_member_id")
        .eq("project_id", projectId)
        .eq("user_id", userId)
        .maybeSingle();

    if (error) throw error;

    return Boolean(data);
};

// Retrieve an active ticket and verify that the user belongs to its project.
const getAccessibleTicket = async (ticketId, organizationId, userId) => {
    const { data: ticket, error } = await supabaseAdmin
        .from("tickets")
        .select("ticket_id, organization_id, project_id, title, created_by, assigned_to")
        .eq("ticket_id", ticketId)
        .eq("organization_id", organizationId)
        .is("deleted_at", null)
        .maybeSingle();

    if (error) throw error;

    if (!ticket) return null;

    // Only project members can access comments on this ticket.
    const isMember = await projectMemberExists(
        ticket.project_id,
        userId
    );

    if (!isMember) {
        return false;
    }

    return ticket;
};


// ============================================================
// 1. CREATE COMMENT
// POST /api/tickets/:ticketId/comments
// ============================================================

const createComment = async (req, res) => {
    try {
        // STEP 1: Get authenticated user information.
        const { user_id, organization_id } = req.user;

        // Get ticket ID from URL and comment content from request body.
        const { ticketId } = req.params;
        const { content } = req.body;

        // STEP 2: Validate ticket ID.
        if (!isValidUUID(ticketId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ticket ID."
            });
        }

        // STEP 3: Validate comment content.
        if (typeof content !== "string" || !content.trim()) {
            return res.status(400).json({
                success: false,
                message: "Comment content is required."
            });
        }

        if (content.trim().length > 5000) {
            return res.status(400).json({
                success: false,
                message: "Comment cannot exceed 5000 characters."
            });
        }

        // STEP 4: Check ticket existence and project membership.
        const ticket = await getAccessibleTicket(
            ticketId,
            organization_id,
            user_id
        );

        if (ticket === false) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this project."
            });
        }

        if (!ticket) {
            return res.status(404).json({
                success: false,
                message: "Ticket not found."
            });
        }

        // STEP 5: Insert the new comment.
        const { data: comment, error: commentError } = await supabaseAdmin
            .from("comments")
            .insert({
                ticket_id: ticketId,
                user_id: user_id,
                content: content.trim()
            })
            .select()
            .single();

        if (commentError) throw commentError;

        // STEP 6: Record the comment creation in ticket activities.
        const { error: activityError } = await supabaseAdmin
            .from("ticket_activities")
            .insert({
                ticket_id: ticketId,
                organization_id: organization_id,
                user_id: user_id,
                activity_type: "COMMENT_ADDED",
                description: "A comment was added to the ticket.",
                metadata: {
                    comment_id: comment.comment_id
                }
            });

        const warnings = [];

        if (activityError) {
            console.error("Comment activity error:", activityError.message);

            warnings.push(
                "Comment added, but activity could not be recorded."
            );
        }

        // STEP 7: Notify the ticket creator and assignee, excluding the sender.
        const recipientIds = [
            ticket.created_by,
            ticket.assigned_to
        ].filter((id, index, array) =>
            id &&
            id !== user_id &&
            array.indexOf(id) === index
        );

        if (recipientIds.length > 0) {
            try {
                await createNotifications({
                    organization_id: organization_id,
                    sender_id: user_id,
                    recipient_ids: recipientIds,
                    type: "TICKET_COMMENTED",
                    title: "New Ticket Comment",
                    message: `A new comment was added to ticket "${ticket.title}".`,
                    reference_type: "TICKET",
                    reference_id: ticketId
                });
            } catch (notificationError) {
                console.error(
                    "Comment notification error:",
                    notificationError.message
                );

                warnings.push(
                    "Comment added, but notification could not be sent."
                );
            }
        }

        // STEP 8: Return the newly created comment.
        return res.status(201).json({
            success: true,
            message: "Comment added successfully.",
            warnings: warnings.length > 0 ? warnings : undefined,
            data: comment
        });

    } catch (error) {
        console.error("Create Comment Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error while creating comment.",
            error: error.message
        });
    }
};


// ============================================================
// 2. GET ALL COMMENTS
// GET /api/tickets/:ticketId/comments
// ============================================================

const getComments = async (req, res) => {
    try {
        // STEP 1: Get authenticated user information.
        const { user_id, organization_id } = req.user;
        const { ticketId } = req.params;

        // STEP 2: Validate ticket ID.
        if (!isValidUUID(ticketId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ticket ID."
            });
        }

        // STEP 3: Verify ticket access.
        const ticket = await getAccessibleTicket(
            ticketId,
            organization_id,
            user_id
        );

        if (ticket === false) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this project."
            });
        }

        if (!ticket) {
            return res.status(404).json({
                success: false,
                message: "Ticket not found."
            });
        }

        // STEP 4: Retrieve all active comments for this ticket.
        const { data: comments, error: commentsError } =
            await supabaseAdmin
                .from("comments")
                .select("*")
                .eq("ticket_id", ticketId)
                .is("deleted_at", null)
                .order("created_at", { ascending: true });

        if (commentsError) throw commentsError;

        // STEP 5: Collect unique user IDs to retrieve author details.
        const userIds = [
            ...new Set(
                comments
                    .map((comment) => comment.user_id)
                    .filter(Boolean)
            )
        ];

        let users = [];

        // Avoid a database query when there are no comments.
        if (userIds.length > 0) {
            const { data: userData, error: usersError } =
                await supabaseAdmin
                    .from("users")
                    .select("user_id, name, email")
                    .in("user_id", userIds)
                    .eq("organization_id", organization_id);

            if (usersError) throw usersError;

            users = userData || [];
        }

        // STEP 6: Create a lookup map for comment authors.
        const userMap = {};

        users.forEach((user) => {
            userMap[user.user_id] = {
                user_id: user.user_id,
                name: user.name,
                email: user.email
            };
        });

        // STEP 7: Attach author details to each comment.
        const enrichedComments = comments.map((comment) => ({
            ...comment,
            author: userMap[comment.user_id] || null
        }));

        // STEP 8: Return comments.
        return res.status(200).json({
            success: true,
            message: "Comments retrieved successfully.",
            count: enrichedComments.length,
            data: enrichedComments
        });

    } catch (error) {
        console.error("Get Comments Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error while retrieving comments.",
            error: error.message
        });
    }
};


// ============================================================
// 3. UPDATE COMMENT
// PUT /api/tickets/:ticketId/comments/:commentId
// ============================================================

const updateComment = async (req, res) => {
    try {
        // STEP 1: Get authenticated user information.
        const { user_id, organization_id } = req.user;
        const { ticketId, commentId } = req.params;
        const { content } = req.body;

        // STEP 2: Validate ticket and comment IDs.
        if (!isValidUUID(ticketId) || !isValidUUID(commentId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ticket ID or comment ID."
            });
        }

        // STEP 3: Validate updated comment content.
        if (typeof content !== "string" || !content.trim()) {
            return res.status(400).json({
                success: false,
                message: "Comment content is required."
            });
        }

        if (content.trim().length > 5000) {
            return res.status(400).json({
                success: false,
                message: "Comment cannot exceed 5000 characters."
            });
        }

        // STEP 4: Verify ticket access.
        const ticket = await getAccessibleTicket(
            ticketId,
            organization_id,
            user_id
        );

        if (ticket === false) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this project."
            });
        }

        if (!ticket) {
            return res.status(404).json({
                success: false,
                message: "Ticket not found."
            });
        }

        // STEP 5: Find the active comment belonging to this ticket.
        const { data: existingComment, error: findError } =
            await supabaseAdmin
                .from("comments")
                .select("*")
                .eq("comment_id", commentId)
                .eq("ticket_id", ticketId)
                .is("deleted_at", null)
                .maybeSingle();

        if (findError) throw findError;

        if (!existingComment) {
            return res.status(404).json({
                success: false,
                message: "Comment not found."
            });
        }

        // STEP 6: Only the original comment author can edit it.
        if (existingComment.user_id !== user_id) {
            return res.status(403).json({
                success: false,
                message: "You can only edit your own comments."
            });
        }

        // STEP 7: Avoid unnecessary updates when content is unchanged.
        if (existingComment.content === content.trim()) {
            return res.status(200).json({
                success: true,
                message: "No changes detected in the comment.",
                data: existingComment
            });
        }

        // STEP 8: Update the comment content.
        const { data: updatedComment, error: updateError } =
            await supabaseAdmin
                .from("comments")
                .update({
                    content: content.trim()
                })
                .eq("comment_id", commentId)
                .eq("ticket_id", ticketId)
                .is("deleted_at", null)
                .select()
                .single();

        if (updateError) throw updateError;

        // STEP 9: Record the edit in ticket activities.
        const { error: activityError } = await supabaseAdmin
            .from("ticket_activities")
            .insert({
                ticket_id: ticketId,
                organization_id: organization_id,
                user_id: user_id,
                activity_type: "COMMENT_EDITED",
                description: "A ticket comment was edited.",
                metadata: {
                    comment_id: commentId
                }
            });

        const warnings = [];

        if (activityError) {
            console.error("Comment activity error:", activityError.message);

            warnings.push(
                "Comment updated, but activity could not be recorded."
            );
        }

        // STEP 10: Return the updated comment.
        return res.status(200).json({
            success: true,
            message: "Comment updated successfully.",
            warnings: warnings.length > 0 ? warnings : undefined,
            data: updatedComment
        });

    } catch (error) {
        console.error("Update Comment Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error while updating comment.",
            error: error.message
        });
    }
};


// ============================================================
// 4. DELETE COMMENT (SOFT DELETE)
// DELETE /api/tickets/:ticketId/comments/:commentId
// ============================================================

const deleteComment = async (req, res) => {
    try {
        // STEP 1: Get authenticated user information.
        const { user_id, organization_id } = req.user;
        const { ticketId, commentId } = req.params;

        // STEP 2: Validate ticket and comment IDs.
        if (!isValidUUID(ticketId) || !isValidUUID(commentId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ticket ID or comment ID."
            });
        }

        // STEP 3: Verify ticket access.
        const ticket = await getAccessibleTicket(
            ticketId,
            organization_id,
            user_id
        );

        if (ticket === false) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this project."
            });
        }

        if (!ticket) {
            return res.status(404).json({
                success: false,
                message: "Ticket not found."
            });
        }

        // STEP 4: Find the active comment belonging to this ticket.
        const { data: existingComment, error: findError } =
            await supabaseAdmin
                .from("comments")
                .select("*")
                .eq("comment_id", commentId)
                .eq("ticket_id", ticketId)
                .is("deleted_at", null)
                .maybeSingle();

        if (findError) throw findError;

        if (!existingComment) {
            return res.status(404).json({
                success: false,
                message: "Comment not found."
            });
        }

        // STEP 5: Only the original comment author can delete it.
        if (existingComment.user_id !== user_id) {
            return res.status(403).json({
                success: false,
                message: "You can only delete your own comments."
            });
        }

        // STEP 6: Soft-delete the comment instead of physically deleting it.
        const deletedAt = new Date().toISOString();

        const { data: deletedComment, error: deleteError } =
            await supabaseAdmin
                .from("comments")
                .update({
                    deleted_at: deletedAt
                })
                .eq("comment_id", commentId)
                .eq("ticket_id", ticketId)
                .is("deleted_at", null)
                .select()
                .single();

        if (deleteError) throw deleteError;

        // STEP 7: Record the deletion in ticket activities.
        const { error: activityError } = await supabaseAdmin
            .from("ticket_activities")
            .insert({
                ticket_id: ticketId,
                organization_id: organization_id,
                user_id: user_id,
                activity_type: "COMMENT_DELETED",
                description: "A ticket comment was deleted.",
                metadata: {
                    comment_id: commentId
                }
            });

        const warnings = [];

        if (activityError) {
            console.error("Comment activity error:", activityError.message);

            warnings.push(
                "Comment deleted, but activity could not be recorded."
            );
        }

        // STEP 8: Return the soft-deleted comment.
        return res.status(200).json({
            success: true,
            message: "Comment deleted successfully.",
            warnings: warnings.length > 0 ? warnings : undefined,
            data: deletedComment
        });

    } catch (error) {
        console.error("Delete Comment Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error while deleting comment.",
            error: error.message
        });
    }
};


// ============================================================
// EXPORT ALL COMMENT CONTROLLERS
// ============================================================

module.exports = {
    createComment,
    getComments,
    updateComment,
    deleteComment
};
