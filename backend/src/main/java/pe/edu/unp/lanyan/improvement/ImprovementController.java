package pe.edu.unp.lanyan.improvement;

import java.util.List;
import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pe.edu.unp.lanyan.improvement.ImprovementService.*;

@RestController
@RequestMapping("/api/v1/improvement/initiatives")
public class ImprovementController {
    private final ImprovementService improvement;
    public ImprovementController(ImprovementService improvement) { this.improvement = improvement; }

    @GetMapping
    public List<InitiativeView> list() { return improvement.list(); }

    @PostMapping
    public ResponseEntity<InitiativeView> create(@Valid @RequestBody CreateInitiativeRequest body) {
        return ResponseEntity.status(201).body(improvement.create(body));
    }

    @PostMapping("/{id}/advance")
    public InitiativeView advance(@PathVariable UUID id, @Valid @RequestBody AdvanceRequest body) { return improvement.advance(id, body); }

    @PostMapping("/{id}/close")
    public InitiativeView close(@PathVariable UUID id, @Valid @RequestBody CloseRequest body) { return improvement.close(id, body); }
}
