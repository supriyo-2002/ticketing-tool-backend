
const { supabaseAdmin } = require("../config/supabase");

// Validate UUID values before using them in database queries.
const isValidUUID = (value) => {
    const uuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    return uuidRegex.test(value);
};

// Check whether the logged-in user belongs to the selected project.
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

// Retrieve an active ticket and verify that the user can access it.
const getAccessibleTicket = async (ticketId, organizationId, userId) => {
    const { data: ticket, error } = await supabaseAdmin
        .from("tickets")
        .select("ticket_id, organization_id, project_id")
        .eq("ticket_id", ticketId)
        .eq("organization_id", organizationId)
        .is("deleted_at", null)
        .maybeSingle();

    if (error) throw error;

    // Return null when the ticket does not exist or is deleted.
    if (!ticket) return null;

    // Only project members can access ticket activities and history.
    const isMember = await projectMemberExists(
        ticket.project_id,
        userId
    );

    if (!isMember) return false;

    return ticket;
};

// Get user profiles for activity/history records.
const getUserProfiles = async (userIds, organizationId) => {
    // Remove null values and duplicate user IDs.
    const uniqueUserIds = [
        ...new Set(userIds.filter(Boolean))
    ];

    // Avoid making a database query when there are no users.
    if (uniqueUserIds.length === 0) return {};

    const { data, error } = await supabaseAdmin
        .from("users")
        .select("user_id, name, email")
        .eq("organization_id", organizationId)
        .in("user_id", uniqueUserIds);

    if (error) throw error;

    // Convert the user list into a lookup object.
    return Object.fromEntries(
        (data || []).map((user) => [user.user_id, user])
    );
};


// =====================================================
// GET TICKET ACTIVITIES
// GET /api/tickets/:ticketId/activities
// =====================================================

const getTicketActivities = async (req, res) => {
    try {
        // Get the authenticated user's information.
        const { user_id, organization_id } = req.user;
        const { ticketId } = req.params;

        // Read pagination parameters.
        const limit = Number(req.query.limit || 50);
        const offset = Number(req.query.offset || 0);

        // Validate ticket ID.
        if (!isValidUUID(ticketId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ticket ID."
            });
        }

        // Validate pagination values.
        if (
            !Number.isInteger(limit) ||
            limit < 1 ||
            limit > 200 ||
            !Number.isInteger(offset) ||
            offset < 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination values. Limit must be 1-200 and offset must be 0 or greater."
            });
        }

        // Verify ticket existence and project membership.
        const ticket = await getAccessibleTicket(
            ticketId,
            organization_id,
            user_id
        );

        if (ticket === null) {
            return res.status(404).json({
                success: false,
                message: "Ticket not found."
            });
        }

        if (ticket === false) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this project."
            });
        }

        // Fetch ticket activities with pagination.
        const { data: activities, error, count } = await supabaseAdmin
            .from("ticket_activities")
            .select("*", { count: "exact" })
            .eq("ticket_id", ticketId)
            .eq("organization_id", organization_id)
            .order("created_at", { ascending: false })
            .range(offset, offset + limit - 1);

        if (error) throw error;

        // Collect the user IDs of activity actors.
        const userIds = (activities || []).map(
            (activity) => activity.user_id
        );

        // Fetch actor profiles.
        const userProfiles = await getUserProfiles(
            userIds,
            organization_id
        );

        // Add actor details to every activity record.
        const enrichedActivities = (activities || []).map(
            (activity) => ({
                ...activity,
                actor: activity.user_id
                    ? userProfiles[activity.user_id] || null
                    : null
            })
        );

        return res.status(200).json({
            success: true,
            message: "Ticket activities retrieved successfully.",
            count: enrichedActivities.length,
            total: count || 0,
            pagination: {
                limit,
                offset
            },
            data: enrichedActivities
        });

    } catch (error) {
        console.error("Get Ticket Activities Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve ticket activities.",
            error: error.message
        });
    }
};


// =====================================================
// GET TICKET HISTORY
// GET /api/tickets/:ticketId/history
// =====================================================

const getTicketHistory = async (req, res) => {
    try {
        // Get the authenticated user's information.
        const { user_id, organization_id } = req.user;
        const { ticketId } = req.params;

        // Read pagination parameters.
        const limit = Number(req.query.limit || 50);
        const offset = Number(req.query.offset || 0);

        // Validate ticket ID.
        if (!isValidUUID(ticketId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ticket ID."
            });
        }

        // Validate pagination values.
        if (
            !Number.isInteger(limit) ||
            limit < 1 ||
            limit > 200 ||
            !Number.isInteger(offset) ||
            offset < 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination values. Limit must be 1-200 and offset must be 0 or greater."
            });
        }

        // Verify ticket existence and project membership.
        const ticket = await getAccessibleTicket(
            ticketId,
            organization_id,
            user_id
        );

        if (ticket === null) {
            return res.status(404).json({
                success: false,
                message: "Ticket not found."
            });
        }

        if (ticket === false) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this project."
            });
        }

        // Fetch field-level ticket history with pagination.
        const { data: history, error, count } = await supabaseAdmin
            .from("ticket_history")
            .select("*", { count: "exact" })
            .eq("ticket_id", ticketId)
            .order("created_at", { ascending: false })
            .range(offset, offset + limit - 1);

        if (error) throw error;

        // Collect the IDs of users who made the changes.
        const userIds = (history || []).map(
            (record) => record.user_id
        );

        // Fetch the corresponding user profiles.
        const userProfiles = await getUserProfiles(
            userIds,
            organization_id
        );

        // Add the changed-by user details to every history record.
        const enrichedHistory = (history || []).map(
            (record) => ({
                ...record,
                changed_by: record.user_id
                    ? userProfiles[record.user_id] || null
                    : null
            })
        );

        return res.status(200).json({
            success: true,
            message: "Ticket history retrieved successfully.",
            count: enrichedHistory.length,
            total: count || 0,
            pagination: {
                limit,
                offset
            },
            data: enrichedHistory
        });

    } catch (error) {
        console.error("Get Ticket History Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve ticket history.",
            error: error.message
        });
    }
};


// Export both controller functions.
module.exports = {
    getTicketActivities,
    getTicketHistory
};
