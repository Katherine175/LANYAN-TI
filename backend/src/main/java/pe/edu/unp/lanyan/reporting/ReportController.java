package pe.edu.unp.lanyan.reporting;

import org.springframework.web.bind.annotation.*;
import pe.edu.unp.lanyan.reporting.ReportService.Summary;

@RestController
@RequestMapping("/api/v1/reports")
public class ReportController {
    private final ReportService reports;
    public ReportController(ReportService reports) { this.reports = reports; }

    @GetMapping("/summary")
    public Summary summary(@RequestParam(required = false) Integer days) { return reports.summary(days); }
}
