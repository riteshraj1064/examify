import os from "os";

// Global in-memory counter for total API hits since boot
global.apiHits = global.apiHits || 0;

export const trackApiHits = (req, res, next) => {
    global.apiHits++;
    next();
};

export const getSystemHealth = (req, res) => {
    try {
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const usedMem = totalMem - freeMem;
        const memUsagePercent = ((usedMem / totalMem) * 100).toFixed(2);

        const processMem = process.memoryUsage();
        const cpus = os.cpus();
        const loadAvg = os.loadavg();
        
        const osUptime = os.uptime();
        const processUptime = process.uptime();

        return res.status(200).json({
            success: true,
            data: {
                server: "Main API Server",
                status: "Operational",
                apiHits: global.apiHits,
                memory: {
                    totalMb: (totalMem / 1024 / 1024).toFixed(2),
                    usedMb: (usedMem / 1024 / 1024).toFixed(2),
                    freeMb: (freeMem / 1024 / 1024).toFixed(2),
                    usagePercent: memUsagePercent
                },
                processMemory: {
                    rssMb: (processMem.rss / 1024 / 1024).toFixed(2),
                    heapTotalMb: (processMem.heapTotal / 1024 / 1024).toFixed(2),
                    heapUsedMb: (processMem.heapUsed / 1024 / 1024).toFixed(2)
                },
                cpu: {
                    cores: cpus.length,
                    model: cpus[0].model,
                    loadAvg // Array: [1m, 5m, 15m]
                },
                uptime: {
                    osSeconds: osUptime,
                    processSeconds: processUptime
                },
                timestamp: new Date()
            }
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to collect system health metrics", error: error.message });
    }
};
