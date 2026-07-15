// Admin Dashboard Actions & Polling
const appointmentsBody = document.getElementById('appointmentsBody');
const emailList = document.getElementById('emailList');
const clearBtn = document.getElementById('clearBtn');

// Helper to format date strings nicely
function formatDate(isoString) {
    const d = new Date(isoString);
    return d.toLocaleString('en-US', { 
        month: 'short', 
        day: 'numeric', 
        hour: '2-digit', 
        minute: '2-digit' 
    });
}

// Fetch and render appointments
async function fetchAppointments() {
    try {
        const response = await fetch('/api/appointments');
        const appointments = await response.json();

        if (appointments.length === 0) {
            appointmentsBody.innerHTML = `
                <tr>
                    <td colspan="6" class="empty-state">
                        <i class="fa-solid fa-calendar-xmark"></i>
                        <p>No bookings registered yet.</p>
                    </td>
                </tr>
            `;
            return;
        }

        appointmentsBody.innerHTML = appointments.map(appt => `
            <tr>
                <td><span class="booking-id">${appt.bookingId}</span></td>
                <td><strong>${appt.name}</strong></td>
                <td>
                    <div style="font-size: 0.85rem; color: #4b5563;">
                        <i class="fa-solid fa-phone" style="font-size: 0.75rem;"></i> <a href="tel:${appt.phone}">${appt.phone}</a><br>
                        <i class="fa-solid fa-envelope" style="font-size: 0.75rem;"></i> ${appt.email}
                    </div>
                </td>
                <td><span style="font-weight: 500;">${appt.service}</span></td>
                <td>
                    <span style="color: #b91c1c; font-weight: 600;">${appt.date}</span><br>
                    <span style="font-size: 0.8rem; color: #4b5563;">${appt.time}</span>
                </td>
                <td>
                    <span class="source-tag ${appt.source.includes('AI') ? 'chat' : 'form'}">
                        ${appt.source}
                    </span>
                </td>
            </tr>
        `).join('');

    } catch (error) {
        console.error('Error fetching appointments:', error);
    }
}

// Fetch and render simulated email logs
async function fetchEmails() {
    try {
        const response = await fetch('/api/emails');
        const emails = await response.json();

        if (emails.length === 0) {
            emailList.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-paper-plane"></i>
                    <p>No simulated emails triggered yet.<br>Create a booking via the website form or chat widget to see logs.</p>
                </div>
            `;
            return;
        }

        emailList.innerHTML = emails.map(email => `
            <div class="email-item">
                <div class="email-item-header">
                    <div>
                        <span class="email-tag ${email.type}">
                            ${email.type === 'owner' ? 'To Clinic Owner' : 'To Customer Confirmation'}
                        </span>
                        <span class="status-badge" style="background-color: ${email.status.includes('successfully') ? '#d1fae5' : email.status.includes('Failed') ? '#fee2e2' : '#f3f4f6'}; color: ${email.status.includes('successfully') ? '#065f46' : email.status.includes('Failed') ? '#991b1b' : '#374151'}; padding: 0.15rem 0.5rem; border-radius: 4px; font-size: 0.7rem; font-weight: 700; margin-left: 0.5rem; display: inline-block; text-transform: uppercase;">
                            Status: ${email.status}
                        </span>
                    </div>
                    <div class="email-subject">${email.subject}</div>
                    <div class="email-meta-line">
                        <span><strong>From:</strong> ${email.from} | <strong>To:</strong> ${email.to}</span>
                        <span style="color: #6b7280; font-size: 0.8rem;">${formatDate(email.timestamp)}</span>
                    </div>
                </div>
                <div class="email-body-preview">
                    <div class="email-iframe-wrapper">
                        ${email.body}
                    </div>
                </div>
            </div>
        `).join('');

    } catch (error) {
        console.error('Error fetching simulated emails:', error);
    }
}

// Clear all data
if (clearBtn) {
    clearBtn.addEventListener('click', async () => {
        if (!confirm('Are you sure you want to clear all bookings and email simulation logs?')) {
            return;
        }

        try {
            const response = await fetch('/api/admin/clear', { method: 'POST' });
            const result = await response.json();
            if (result.success) {
                alert('Database and log simulation cleared successfully.');
                fetchAppointments();
                fetchEmails();
            }
        } catch (error) {
            console.error('Error clearing database logs:', error);
        }
    });
}

// Initial fetch
fetchAppointments();
fetchEmails();

// Poll endpoints every 3 seconds to keep admin screen fully real-time
setInterval(() => {
    fetchAppointments();
    fetchEmails();
}, 3000);
