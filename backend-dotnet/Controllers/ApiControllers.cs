using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using PackYatra.Api.DTOs;
using PackYatra.Api.Repositories;
using PackYatra.Api.Services;

namespace PackYatra.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class CalculationsController : ControllerBase
{
    private readonly ICalculationService _calc;
    public CalculationsController(ICalculationService calc) => _calc = calc;

    [HttpPost("preview")]
    public ActionResult<CalculationResultDto> Preview([FromBody] CalculationPreviewRequest request) =>
        Ok(_calc.Calculate(request));
}

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class BookingsController : ControllerBase
{
    private readonly IBookingRepository _repo;
    public BookingsController(IBookingRepository repo) => _repo = repo;

    [HttpGet]
    public async Task<IActionResult> GetAll(CancellationToken ct) => Ok(await _repo.GetAllAsync(ct));

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id, CancellationToken ct)
    {
        var item = await _repo.GetByIdAsync(id, ct);
        return item is null ? NotFound() : Ok(item);
    }

    [HttpPost]
    [Authorize(Roles = "Admin,Operations")]
    public async Task<IActionResult> Create([FromBody] CreateBookingRequest request, CancellationToken ct)
    {
        var actor = User.Identity?.Name ?? "system";
        var created = await _repo.CreateWithFinancialsAsync(request, actor, ct);
        return CreatedAtAction(nameof(GetById), new { id = created.BookingId }, created);
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> SoftDelete(int id, CancellationToken ct)
    {
        var actor = User.Identity?.Name ?? "system";
        var deleted = await _repo.SoftDeleteAsync(id, actor, ct);
        return deleted ? Ok(new { message = "Booking soft deleted." }) : NotFound();
    }
}
