
const { supabaseAdmin } = require("../config/supabase");

// -------------------------------------------------------------
// HELPER: Count tickets using organization, status, and assignee.
// Optional filters allow us to reuse this function for both roles.
// Soft-deleted tickets are excluded from all dashboard statistics.
// -------------------------------------------------------------
const getTicketCount = async ({
    organizationId,
    statusId = null,
    userId = null
}) => {
    // Start a count query without downloading ticket records.
    let query = supabaseAdmin
        .from("tickets")
        .select("ticket_id", {
            count: "exact",
            head: true
        })
        .eq("organization_id", organizationId)
        .is("deleted_at", null);

    // Filter by status when a status ID is provided.
    if (statusId) {
        query = query.eq("status_id", statusId);
    }

    // Filter by assignee for employee-specific statistics.
    if (userId) {
        query = query.eq("assigned_to", userId);
    }

    // Execute the query and return the exact count.
    const { count, error } = await query;

    if (error) {
        throw error;
    }

    return count ?? 0;
};


// -------------------------------------------------------------
// CONTROLLER: GET DASHBOARD STATISTICS
//
// ADMIN:
// - Organization-wide project and employee counts.
// - Organization-wide ticket counts by status.
//
// EMPLOYEE:
// - Tickets assigned to the logged-in employee.
// - Assigned-ticket counts by status.
// -------------------------------------------------------------
const getDashboard = async (req, res) => {
    try {
        // STEP 1: Read authenticated user information.
        const {
            user_id,
            organization_id,
            role
        } = req.user || {};

        // STEP 2: Verify authentication information.
        if (!user_id || !organization_id || !role) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user information is incomplete."
            });
        }

        // STEP 3: Validate the user's role.
        if (!["ADMIN", "EMPLOYEE"].includes(role)) {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to access the dashboard."
            });
        }

        // STEP 4: Define the five ticket statuses.
        const requiredStatuses = [
            "New / Active",
            "In Progress",
            "Blog / Feedback",
            "Resolved / Done",
            "Closed"
        ];

        // Fetch the status IDs from the database.
        const {
            data: statuses,
            error: statusError
        } = await supabaseAdmin
            .from("statuses")
            .select("status_id, name")
            .in("name", requiredStatuses);

        if (statusError) {
            throw statusError;
        }

        // Create a lookup object containing status names and UUIDs.
        const statusIds = {};

        for (const status of statuses || []) {
            statusIds[status.name] = status.status_id;
        }

        // Check whether any required status is missing.
        const missingStatuses = requiredStatuses.filter(
            (name) => !statusIds[name]
        );

        if (missingStatuses.length > 0) {
            return res.status(500).json({
                success: false,
                message: "Some required ticket statuses are missing.",
                missingStatuses
            });
        }


        // =====================================================
        // STEP 5: ADMIN DASHBOARD
        // =====================================================
        if (role === "ADMIN") {

            // Execute independent count queries in parallel.
            const [
                projectsResult,
                employeesResult,
                totalTickets,
                newActiveTickets,
                inProgressTickets,
                blogFeedbackTickets,
                resolvedDoneTickets,
                closedTickets
            ] = await Promise.all([

                // Count projects belonging to this organization.
                supabaseAdmin
                    .from("projects")
                    .select("project_id", {
                        count: "exact",
                        head: true
                    })
                    .eq("organization_id", organization_id),

                // Count employees in this organization.
                supabaseAdmin
                    .from("users")
                    .select("user_id", {
                        count: "exact",
                        head: true
                    })
                    .eq("organization_id", organization_id)
                    .eq("role", "EMPLOYEE"),

                // Count all active tickets in the organization.
                getTicketCount({
                    organizationId: organization_id
                }),

                // Count New / Active tickets.
                getTicketCount({
                    organizationId: organization_id,
                    statusId: statusIds["New / Active"]
                }),

                // Count In Progress tickets.
                getTicketCount({
                    organizationId: organization_id,
                    statusId: statusIds["In Progress"]
                }),

                // Count Blog / Feedback tickets.
                getTicketCount({
                    organizationId: organization_id,
                    statusId: statusIds["Blog / Feedback"]
                }),

                // Count Resolved / Done tickets.
                getTicketCount({
                    organizationId: organization_id,
                    statusId: statusIds["Resolved / Done"]
                }),

                // Count Closed tickets.
                getTicketCount({
                    organizationId: organization_id,
                    statusId: statusIds["Closed"]
                })
            ]);

            // Check project count query errors.
            if (projectsResult.error) {
                throw projectsResult.error;
            }

            // Check employee count query errors.
            if (employeesResult.error) {
                throw employeesResult.error;
            }

            // STEP 6: Return ADMIN dashboard statistics.
            return res.status(200).json({
                success: true,
                message: "Admin dashboard statistics retrieved successfully.",
                data: {
                    role: "ADMIN",

                    totalProjects: projectsResult.count ?? 0,
                    totalEmployees: employeesResult.count ?? 0,

                    totalTickets,
                    newActiveTickets,
                    inProgressTickets,
                    blogFeedbackTickets,
                    resolvedDoneTickets,
                    closedTickets
                }
            });
        }


        // =====================================================
        // STEP 7: EMPLOYEE DASHBOARD
        // =====================================================

        // Count tickets assigned to this employee,
        // grouped by the five available statuses.
        const [
            assignedTickets,
            newActiveTickets,
            inProgressTickets,
            blogFeedbackTickets,
            resolvedDoneTickets,
            closedTickets
        ] = await Promise.all([

            // Count all active tickets assigned to this employee.
            getTicketCount({
                organizationId: organization_id,
                userId: user_id
            }),

            // Count assigned New / Active tickets.
            getTicketCount({
                organizationId: organization_id,
                statusId: statusIds["New / Active"],
                userId: user_id
            }),

            // Count assigned In Progress tickets.
            getTicketCount({
                organizationId: organization_id,
                statusId: statusIds["In Progress"],
                userId: user_id
            }),

            // Count assigned Blog / Feedback tickets.
            getTicketCount({
                organizationId: organization_id,
                statusId: statusIds["Blog / Feedback"],
                userId: user_id
            }),

            // Count assigned Resolved / Done tickets.
            getTicketCount({
                organizationId: organization_id,
                statusId: statusIds["Resolved / Done"],
                userId: user_id
            }),

            // Count assigned Closed tickets.
            getTicketCount({
                organizationId: organization_id,
                statusId: statusIds["Closed"],
                userId: user_id
            })
        ]);

        // STEP 8: Return EMPLOYEE dashboard statistics.
        return res.status(200).json({
            success: true,
            message: "Employee dashboard statistics retrieved successfully.",
            data: {
                role: "EMPLOYEE",

                assignedTickets,
                newActiveTickets,
                inProgressTickets,
                blogFeedbackTickets,
                resolvedDoneTickets,
                closedTickets
            }
        });

    } catch (error) {
        // Log technical errors for backend debugging.
        console.error("Get Dashboard Error:", error);

        // Return a safe error response.
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve dashboard statistics."
        });
    }
};


// Export the dashboard controller.
module.exports = {
    getDashboard
};
