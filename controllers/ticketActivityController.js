
const { supabaseAdmin } = require("../config/supabase");

// =====================================================
// COMMON HELPERS
// =====================================================

// Validate UUID values before using them in database queries.
const isValidUUID = (value) => {
    if (typeof value !== "string") return false;

    const uuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    return uuidRegex.test(value);
};

// Comment events are excluded because Comments have their own section.
const COMMENT_ACTIVITY_TYPES = [
    "COMMENT_ADDED",
    "COMMENT_EDITED",
    "COMMENT_DELETED"
];

// Events retained in the Global Activity feed for soft-deleted tickets.
const DELETED_TICKET_ACTIVITY_TYPES = [
    "TICKET_DELETED",
    "TICKET_RESTORED"
];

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

// Retrieve a ticket and verify that the user can access it.
//
// ADMIN:
// Can access tickets throughout their organization.
//
// EMPLOYEE:
// Must belong to the project.
// For deleted tickets, can access only tickets they originally created.
const getAccessibleTicket = async (
    ticketId,
    organizationId,
    userId,
    role
) => {
    const { data: ticket, error } = await supabaseAdmin
        .from("tickets")
        .select(`
            ticket_id,
            organization_id,
            project_id,
            created_by,
            deleted_at
        `)
        .eq("ticket_id", ticketId)
        .eq("organization_id", organizationId)
        .maybeSingle();

    if (error) throw error;

    if (!ticket) return null;

    // ADMIN has organization-wide access.
    if (role === "ADMIN") {
        return ticket;
    }

    if (role !== "EMPLOYEE") {
        return false;
    }

    // Employees must be members of the ticket's project.
    const isMember = await projectMemberExists(
        ticket.project_id,
        userId
    );

    if (!isMember) return false;

    // Employees can access deleted tickets only when they created them.
    if (
        ticket.deleted_at !== null &&
        ticket.created_by !== userId
    ) {
        return false;
    }

    return ticket;
};

// Get user profiles for activity/history records.
const getUserProfiles = async (userIds, organizationId) => {
    const uniqueUserIds = [
        ...new Set((userIds || []).filter(Boolean))
    ];

    if (uniqueUserIds.length === 0) return {};

    const { data, error } = await supabaseAdmin
        .from("users")
        .select("user_id, name, email")
        .eq("organization_id", organizationId)
        .in("user_id", uniqueUserIds);

    if (error) throw error;

    return Object.fromEntries(
        (data || []).map((user) => [
            user.user_id,
            user
        ])
    );
};

// Add actor information to activity records.
const enrichActivities = async (activities, organizationId) => {
    const userIds = (activities || []).map(
        (activity) => activity.user_id
    );

    const userProfiles = await getUserProfiles(
        userIds,
        organizationId
    );

    return (activities || []).map((activity) => ({
        activity_id: activity.activity_id,
        activity_type: activity.activity_type,
        description: activity.description,
        metadata: activity.metadata,
        created_at: activity.created_at,

        actor: activity.user_id
            ? userProfiles[activity.user_id] || null
            : null,

        ticket: activity.ticket
            ? {
                ticket_id: activity.ticket.ticket_id,
                title: activity.ticket.title,
                ticket_type: activity.ticket.ticket_type,
                project_id: activity.ticket.project_id
            }
            : null,

        project: activity.ticket?.project || null
    }));
};


// =====================================================
// GET GLOBAL ACTIVITIES
// GET /api/tickets/activities
// =====================================================

const getGlobalActivities = async (req, res) => {
    try {
        const {
            user_id,
            organization_id,
            role
        } = req.user || {};

        // STEP 1: Validate authenticated user.
        if (!user_id || !organization_id || !role) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user information is missing."
            });
        }

        // STEP 2: Read pagination parameters.
        const limit = Number(req.query.limit || 20);
        const offset = Number(req.query.offset || 0);

        const {
            projectId,
            activityType,
            startDate,
            endDate
        } = req.query;

        if (
            !Number.isInteger(limit) ||
            limit < 1 ||
            limit > 100 ||
            !Number.isInteger(offset) ||
            offset < 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination values."
            });
        }

        // STEP 3: Validate optional filters.
        if (projectId && !isValidUUID(projectId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid project ID."
            });
        }

        if (
            (startDate && Number.isNaN(Date.parse(startDate))) ||
            (endDate && Number.isNaN(Date.parse(endDate)))
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid date filter."
            });
        }

        if (
            startDate &&
            endDate &&
            new Date(startDate) > new Date(endDate)
        ) {
            return res.status(400).json({
                success: false,
                message: "Start date cannot be after end date."
            });
        }

        if (
            activityType &&
            (
                typeof activityType !== "string" ||
                activityType.length > 100
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid activity type."
            });
        }

        // STEP 4: Determine accessible projects.
        //
        // ADMIN: All projects in the organization.
        // EMPLOYEE: Only projects where the employee is a member.

        let accessibleProjectIds = null;

        if (role === "EMPLOYEE") {
            const {
                data: memberships,
                error: membershipError
            } = await supabaseAdmin
                .from("project_members")
                .select("project_id")
                .eq("user_id", user_id);

            if (membershipError) throw membershipError;

            accessibleProjectIds = [
                ...new Set(
                    (memberships || []).map(
                        (membership) => membership.project_id
                    )
                )
            ];

            if (accessibleProjectIds.length === 0) {
                return res.status(200).json({
                    success: true,
                    message: "No activities found.",
                    count: 0,
                    total: 0,
                    pagination: { limit, offset },
                    data: []
                });
            }
        } else if (role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to view activities."
            });
        }

        // STEP 5: Create a reusable query builder.
        //
        // We intentionally use two queries:
        //
        // QUERY A:
        // Active tickets - show all their non-comment activities.
        //
        // QUERY B:
        // Deleted tickets - show only deletion/restoration events.
        //
        // This ensures deleted tickets are not completely hidden.

        const buildActivityQuery = (deletedTickets) => {
            let query = supabaseAdmin
                .from("ticket_activities")
                .select(`
                    activity_id,
                    ticket_id,
                    organization_id,
                    user_id,
                    activity_type,
                    description,
                    metadata,
                    created_at,
                    ticket:tickets!inner (
                        ticket_id,
                        title,
                        ticket_type,
                        project_id,
                        organization_id,
                        deleted_at,
                        project:projects!inner (
                            project_id,
                            name
                        )
                    )
                `, { count: "exact" })
                .eq("organization_id", organization_id)
                .eq("ticket.organization_id", organization_id)
                .not(
                    "activity_type",
                    "in",
                    '("COMMENT_ADDED","COMMENT_EDITED","COMMENT_DELETED")'
                );

            // Separate active and deleted tickets.
            if (deletedTickets) {
                query = query
                    .not("ticket.deleted_at", "is", null)
                    .in(
                        "activity_type",
                        DELETED_TICKET_ACTIVITY_TYPES
                    );
            } else {
                query = query.is(
                    "ticket.deleted_at",
                    null
                );
            }

            // Restrict employees to their accessible projects.
            if (accessibleProjectIds !== null) {
                query = query.in(
                    "ticket.project_id",
                    accessibleProjectIds
                );
            }

            // Apply optional project filter.
            if (projectId) {
                query = query.eq(
                    "ticket.project_id",
                    projectId
                );
            }

            // Apply optional activity type filter.
            if (activityType) {
                query = query.eq(
                    "activity_type",
                    activityType
                );
            }

            // Apply date filters.
            if (startDate) {
                query = query.gte(
                    "created_at",
                    startDate
                );
            }

            if (endDate) {
                query = query.lte(
                    "created_at",
                    endDate
                );
            }

            return query;
        };

        // STEP 6: Fetch the newest records from both queries.
        //
        // Fetching offset + limit records from each query is enough
        // to calculate the requested page after merging two sorted lists.

        const requiredRecords = offset + limit;

        const activeQuery = buildActivityQuery(false)
            .order("created_at", { ascending: false })
            .range(0, requiredRecords - 1);

        const deletedQuery = buildActivityQuery(true)
            .order("created_at", { ascending: false })
            .range(0, requiredRecords - 1);

        const [
            activeResult,
            deletedResult
        ] = await Promise.all([
            activeQuery,
            deletedQuery
        ]);

        if (activeResult.error) throw activeResult.error;
        if (deletedResult.error) throw deletedResult.error;

        // STEP 7: Merge both result sets.
        const allActivities = [
            ...(activeResult.data || []),
            ...(deletedResult.data || [])
        ];

        // Sort newest first.
        allActivities.sort(
            (a, b) =>
                new Date(b.created_at).getTime() -
                new Date(a.created_at).getTime()
        );

        // Apply global pagination after merging.
        const paginatedActivities = allActivities.slice(
            offset,
            offset + limit
        );

        // Calculate total records across both queries.
        const total =
            (activeResult.count || 0) +
            (deletedResult.count || 0);

        // STEP 8: Add actor and related ticket information.
        const enrichedActivities = await enrichActivities(
            paginatedActivities,
            organization_id
        );

        // STEP 9: Return the global activity feed.
        return res.status(200).json({
            success: true,
            message: "Global activities retrieved successfully.",
            count: enrichedActivities.length,
            total,
            pagination: {
                limit,
                offset
            },
            data: enrichedActivities
        });

    } catch (error) {
        console.error("Get Global Activities Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve global activities.",
            error: error.message
        });
    }
};


// =====================================================
// GET TICKET ACTIVITIES
// GET /api/tickets/:ticketId/activities
// =====================================================

const getTicketActivities = async (req, res) => {
    try {
        const {
            user_id,
            organization_id,
            role
        } = req.user || {};

        const { ticketId } = req.params;

        // STEP 1: Validate authenticated user.
        if (!user_id || !organization_id || !role) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user information is missing."
            });
        }

        // STEP 2: Validate ticket ID.
        if (!isValidUUID(ticketId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ticket ID."
            });
        }

        // STEP 3: Validate pagination.
        const limit = Number(req.query.limit || 50);
        const offset = Number(req.query.offset || 0);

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

        // STEP 4: Verify ticket access.
        //
        // This helper allows an authorized user to retrieve
        // activities even when the ticket is soft-deleted.

        const ticket = await getAccessibleTicket(
            ticketId,
            organization_id,
            user_id,
            role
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
                message: "You do not have access to this ticket."
            });
        }

        // STEP 5: Fetch this ticket's activities only.
        // Comments are excluded because they have their own API.

        const {
            data: activities,
            error,
            count
        } = await supabaseAdmin
            .from("ticket_activities")
            .select("*", { count: "exact" })
            .eq("ticket_id", ticketId)
            .eq("organization_id", organization_id)
            .not(
                "activity_type",
                "in",
                '("COMMENT_ADDED","COMMENT_EDITED","COMMENT_DELETED")'
            )
            .order("created_at", { ascending: false })
            .range(offset, offset + limit - 1);

        if (error) throw error;

        // STEP 6: Add actor information.
        const userIds = (activities || []).map(
            (activity) => activity.user_id
        );

        const userProfiles = await getUserProfiles(
            userIds,
            organization_id
        );

        const enrichedActivities = (activities || []).map(
            (activity) => ({
                ...activity,
                actor: activity.user_id
                    ? userProfiles[activity.user_id] || null
                    : null
            })
        );

        // STEP 7: Return the ticket's complete event timeline.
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
        const {
            user_id,
            organization_id,
            role
        } = req.user || {};

        const { ticketId } = req.params;

        // STEP 1: Validate authenticated user.
        if (!user_id || !organization_id || !role) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user information is missing."
            });
        }

        // STEP 2: Validate ticket ID.
        if (!isValidUUID(ticketId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ticket ID."
            });
        }

        // STEP 3: Validate pagination.
        const limit = Number(req.query.limit || 50);
        const offset = Number(req.query.offset || 0);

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

        // STEP 4: Verify ticket access.
        const ticket = await getAccessibleTicket(
            ticketId,
            organization_id,
            user_id,
            role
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
                message: "You do not have access to this ticket."
            });
        }

        // STEP 5: Fetch field-level history for this ticket.
        const {
            data: history,
            error,
            count
        } = await supabaseAdmin
            .from("ticket_history")
            .select("*", { count: "exact" })
            .eq("ticket_id", ticketId)
            .order("created_at", { ascending: false })
            .range(offset, offset + limit - 1);

        if (error) throw error;

        // STEP 6: Fetch the users who made the changes.
        const userIds = (history || []).map(
            (record) => record.user_id
        );

        const userProfiles = await getUserProfiles(
            userIds,
            organization_id
        );

        // STEP 7: Add changed-by information.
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


// =====================================================
// EXPORT CONTROLLER FUNCTIONS
// =====================================================

module.exports = {
    getGlobalActivities,
    getTicketActivities,
    getTicketHistory
};
