package pe.edu.unp.lanyan.strategy;

import java.util.List;
import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import pe.edu.unp.lanyan.identity.infrastructure.AccountPrincipal;
import pe.edu.unp.lanyan.strategy.StrategyService.*;

@RestController
@RequestMapping("/api/v1/strategy")
public class StrategyController {
    private final StrategyService strategy;
    public StrategyController(StrategyService strategy) { this.strategy = strategy; }

    @GetMapping("/portfolio")
    public PortfolioView portfolio() { return strategy.portfolio(); }

    @PostMapping("/proposals")
    public ResponseEntity<ProposalView> propose(@Valid @RequestBody ProposalRequest body) { return ResponseEntity.status(201).body(strategy.propose(body)); }

    @PostMapping("/proposals/{id}/decision")
    public ProposalView decide(@PathVariable UUID id, @Valid @RequestBody ProposalDecision body) { return strategy.decide(id, body); }

    @GetMapping("/finance")
    public FinanceView finance(@RequestParam(required = false) String period) { return strategy.finance(period); }

    @PostMapping("/costs")
    public ResponseEntity<CostView> addCost(@Valid @RequestBody CostRequest body) { return ResponseEntity.status(201).body(strategy.addCost(body)); }

    @DeleteMapping("/costs/{id}")
    public ResponseEntity<Void> deleteCost(@PathVariable UUID id) {
        strategy.deleteCost(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/demand")
    public DemandView demand(@RequestParam(required = false) Integer days) { return strategy.demand(days); }

    @GetMapping("/satisfaction")
    public SatisfactionView satisfaction() { return strategy.satisfaction(); }

    @GetMapping("/surveys/pending")
    public List<PendingSurvey> pending(@AuthenticationPrincipal AccountPrincipal me) { return strategy.pendingSurveys(me.getId()); }

    @PostMapping("/surveys")
    public ResponseEntity<Void> answer(@Valid @RequestBody SurveyRequest body, @AuthenticationPrincipal AccountPrincipal me) {
        strategy.answer(body, me.getId());
        return ResponseEntity.status(201).build();
    }
}
